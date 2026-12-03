import KvConst from '../src/const/kv-const';
import { beforeAll, beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { env, createExecutionContext, waitOnExecutionContext, fetchMock } from 'cloudflare:test';
import { dbInit } from '../src/init/init.js';
import { email } from '../src/email/email.js';
import forwardSourceService from '../src/service/forward-source-service.js';
import otpSmsService from '../src/service/otp-sms-service.js';
import userService from '../src/service/user-service.js';

const gateway = 'https://sms-gateway.example.com';
const outbox = '/api/v1/outbox';
const jobId = `out_${'1'.repeat(32)}`;
const bindings = () => ({
	...env, OTP_SMS_GATEWAY_URL: gateway, OTP_SMS_DEVICE_KEY: 'device-test-key',
	OTP_SMS_ACCESS_CLIENT_ID: 'fixture-access-id', OTP_SMS_ACCESS_CLIENT_SECRET: 'fixture-access-secret'
});
const authHeaders = {
	authorization: 'Bearer device-test-key', 'cf-access-client-id': 'fixture-access-id',
	'cf-access-client-secret': 'fixture-access-secret'
};
let source;
let otherSource;
let outlookSource;
let directInbox;
let c;

beforeAll(async () => {
	const values = new Map();
	c = {
		env: bindings(), req: { header: () => env.jwt_secret }, text: value => value,
		set: (key, value) => values.set(key, value), get: key => values.get(key)
	};
	await dbInit.init(c);
	const admin = await userService.selectByEmailIncludeDel(c, env.admin);
	const userId = admin?.userId ?? (await c.env.db.prepare(`INSERT INTO user (email, password, salt)
		VALUES (?, 'test-hash', 'test-salt') RETURNING user_id`).bind(env.admin).first()).user_id;
	source = await forwardSourceService.create(c, { provider: 'gmail', sourceEmail: 'first.inbox@gmail.com', domain: 'example.com' }, userId);
	otherSource = await forwardSourceService.create(c, { provider: 'gmail', sourceEmail: 'other@gmail.com', domain: 'example.com' }, userId);
	outlookSource = await forwardSourceService.create(c, { provider: 'outlook', sourceEmail: 'recipient@outlook.com', domain: 'example.com' }, userId);
	const receiveEmail = 'sms-direct@example.com';
	const { account_id: accountId } = await c.env.db.prepare(`INSERT INTO account (email, user_id, name)
		VALUES (?, ?, 'SMS inbox') RETURNING account_id`).bind(receiveEmail, userId).first();
	directInbox = { receiveEmail, accountId };
	await forwardSourceService.markActive(c, { sourceId: source.sourceId }, userId);
	await forwardSourceService.markActive(c, { sourceId: otherSource.sourceId }, userId);
	await forwardSourceService.markActive(c, { sourceId: outlookSource.sourceId }, userId);
});

beforeEach(async () => {
	fetchMock.activate();
	fetchMock.disableNetConnect();
	await c.env.db.prepare('DELETE FROM otp_sms_job').run();
	await configure();
});

afterEach(() => {
	try {
		fetchMock.assertNoPendingInterceptors();
	} finally {
		fetchMock.deactivate();
	}
});

function configure(accountIds = [source.accountId], options = {}) {
	return otpSmsService.save(c.env, { enabled: true, phone: '13800138000', senders: 'issuer.example', accountIds, rules: [], markRead: false, ...options });
}

function makeMail({ target = source, direct = false, body = 'Your verification code is: 482913.', messageId = crypto.randomUUID(), authFirst = '', age = 0 } = {}) {
	const to = target.receiveEmail;
	const gmail = target.sourceEmail?.endsWith('@gmail.com') && !direct;
	const sender = gmail ? `${target.sourceEmail.split('@')[0]}+caf_=${to.replace('@', '=')}@gmail.com` : 'code@issuer.example';
	const rootAuth = `Authentication-Results: mx.cloudflare.net; spf=pass (Cloudflare evaluation) smtp.mailfrom=${sender}; dmarc=pass header.from=issuer.example`;
	const raw = [
		...(authFirst ? [`Authentication-Results: ${authFirst}`] : []), rootAuth,
		'From: code@issuer.example', `To: ${target.sourceEmail || to}`, 'Subject: Sign-in verification',
		`Date: ${new Date(Date.now() - age * 1000).toUTCString()}`, `Message-ID: <${messageId}@issuer.example>`,
		'Content-Type: text/plain; charset=UTF-8', '', body
	].join('\r\n');
	return { from: sender, to, raw, headers: new Headers(), setReject: reason => { throw new Error(reason); } };
}

async function deliver(message) {
	const ctx = createExecutionContext();
	await email(message, c.env, ctx);
	await waitOnExecutionContext(ctx);
}

function mockPost(status, data, capture = () => {}) {
	fetchMock.get(gateway).intercept({ path: outbox, method: 'POST', headers: authHeaders })
		.reply(request => {
			capture(request);
			return { statusCode: status, data: JSON.stringify(data) };
		});
}

const jobs = () => c.env.db.prepare('SELECT * FROM otp_sms_job').all().then(result => result.results);

describe('configurable inbox SMS forwarding', () => {
	it('paginates sending history from newest to oldest with ten records per page', async () => {
		const now = Math.floor(Date.now() / 1000);
		const insert = c.env.db.prepare(`INSERT INTO otp_sms_job
			(job_key, source_id, email_id, revision, masked_phone, created_at, expires_at, next_at)
			VALUES (?, 0, ?, '', '', ?, 0, 0)`);
		await c.env.db.batch(Array.from({ length: 11 }, (_, index) =>
			insert.bind(`history-${index}`, index, now - 11 + index)
		));

		const firstPage = await otpSmsService.history(c.env);
		expect(firstPage).toMatchObject({ page: 1, pageSize: 10, total: 11 });
		expect(firstPage.records.map(record => record.email_id)).toEqual([10, 9, 8, 7, 6, 5, 4, 3, 2, 1]);

		const secondPage = await otpSmsService.history(c.env, 2);
		expect(secondPage).toMatchObject({ page: 2, pageSize: 10, total: 11 });
		expect(secondPage.records.map(record => record.email_id)).toEqual([0]);
		expect(await otpSmsService.history(c.env, 3)).toEqual(secondPage);
	});

	it('submits a new code, deduplicates redelivery and tracks carrier submission', async () => {
		mockPost(202, { id: jobId, status: 'queued' }, request => {
			expect(JSON.parse(request.body)).toEqual({ to: '+8613800138000', text: '【YeeMail】issuer.example 验证码 482913' });
		});
		const messageId = crypto.randomUUID();
		await deliver(makeMail({ messageId }));
		await deliver(makeMail({ messageId }));
		const [job] = await jobs();
		expect(await jobs()).toHaveLength(1);
		expect(job).toMatchObject({ state: 'accepted', gateway_id: jobId, masked_phone: '••••8000', attempts: 1 });
		expect(job.sms_text).toBe('【YeeMail】issuer.example 验证码 482913');
		fetchMock.get(gateway).intercept({ path: `${outbox}/${jobId}`, method: 'GET', headers: authHeaders })
			.reply(200, { id: jobId, status: 'submitted', delivery_status: 'unconfirmed' });
		await c.env.db.prepare('UPDATE otp_sms_job SET next_at = 0').run();
		await otpSmsService.processDue(c.env);
		expect((await jobs())[0].state).toBe('submitted');
		const [record] = (await otpSmsService.history(c.env)).records;
		expect(record).toMatchObject({
			state: 'submitted', delivery_status: 'unconfirmed', mailbox: source.sourceEmail, sender: 'code@issuer.example'
		});
		expect(JSON.stringify(record)).not.toContain('482913');
		expect(await otpSmsService.historyContent(c.env, record.id)).toEqual({ text: job.sms_text });
		await c.env.db.prepare('UPDATE otp_sms_job SET sms_text = NULL').run();
		expect(await otpSmsService.historyContent(c.env, record.id)).toEqual({ text: null });
		await c.env.db.prepare('UPDATE otp_sms_job SET sms_text = ?, created_at = unixepoch() - 604801').bind(job.sms_text).run();
		expect(await otpSmsService.historyContent(c.env, record.id)).toEqual({ text: null });
	});

	it('marks the original email read after submission without cancelling the pending job', async () => {
		mockPost(202, { id: jobId, status: 'queued' });
		await deliver(makeMail());
		const [job] = await jobs();
		const unread = () => c.env.db.prepare('SELECT unread FROM email WHERE email_id = ?')
			.bind(job.email_id).first().then(row => row.unread);
		expect(await unread()).toBe(0);

		expect((await configure([source.accountId], { markRead: true })).markRead).toBe(true);
		fetchMock.get(gateway).intercept({ path: `${outbox}/${jobId}`, method: 'GET', headers: authHeaders })
			.reply(200, { id: jobId, status: 'submitted', delivery_status: 'unconfirmed' });
		await c.env.db.prepare('UPDATE otp_sms_job SET next_at = 0').run();
		await otpSmsService.processDue(c.env);

		expect((await jobs())[0].state).toBe('submitted');
		expect(await unread()).toBe(1);
	});

	it.each([
		['delivered', [{ delivery: 'delivered' }], null],
		['failed', [{ delivery: 'delivery_failed', delivery_code: 64 }], 64]
	])('keeps the carrier delivery result %s after submission', async (delivery, parts, code) => {
		mockPost(202, { id: jobId, status: 'queued' });
		await deliver(makeMail());
		const receipt = fetchMock.get(gateway);
		receipt.intercept({ path: `${outbox}/${jobId}`, method: 'GET', headers: authHeaders })
			.reply(200, { id: jobId, status: 'submitted', delivery_status: 'unconfirmed' });
		await c.env.db.prepare('UPDATE otp_sms_job SET next_at = 1').run();
		await otpSmsService.processDue(c.env);
		receipt.intercept({ path: `${outbox}/${jobId}`, method: 'GET', headers: authHeaders })
			.reply(200, { id: jobId, status: 'submitted', delivery_status: delivery, parts });
		await c.env.db.prepare('UPDATE otp_sms_job SET next_at = 1').run();
		await otpSmsService.processDue(c.env);
		expect((await jobs())[0]).toMatchObject({ state: 'submitted', delivery_status: delivery, delivery_code: code, next_at: 0 });
	});

	it('records nested firmware errors and later modem rejection reasons', async () => {
		mockPost(503, { error: { code: 'SIM_NOT_READY', message: 'device-specific message' } });
		await deliver(makeMail());
		expect((await jobs())[0]).toMatchObject({ state: 'pending', detail: 'SIM_NOT_READY' });
		await c.env.db.prepare('UPDATE otp_sms_job SET next_at = 0').run();
		mockPost(200, { id: jobId, status: 'failed', error: '+CMS ERROR: 302' });
		await otpSmsService.processDue(c.env);
		expect((await otpSmsService.history(c.env)).records[0]).toMatchObject({ state: 'failed', detail: 'CMS_302' });
	});

	it('keeps direct delivery, other sources, ambiguous or expired codes, and untrusted results in the inbox only', async () => {
		await deliver(makeMail({ direct: true }));
		await deliver(makeMail({ target: otherSource }));
		await deliver(makeMail({ body: 'Verification code: 482913. Verification code: 139910.' }));
		await deliver(makeMail({ body: 'Original details below.\r\n-----Original Message-----\r\nVerification code: 482913.' }));
		await deliver(makeMail({ age: 360 }));
		await deliver(makeMail({ authFirst: 'mx.cloudflare.net; spf=fail smtp.mailfrom=gmail.com; dmarc=fail header.from=issuer.example' }));
		expect(await jobs()).toHaveLength(0);
		const { count } = await c.env.db.prepare('SELECT COUNT(*) AS count FROM email WHERE account_id IN (?, ?) AND is_del = 0')
			.bind(source.accountId, otherSource.accountId).first();
		expect(count).toBeGreaterThanOrEqual(6);
	});

	it('listens to multiple selected inboxes and shows their source in history', async () => {
		const selected = [directInbox.accountId, otherSource.accountId, outlookSource.accountId];
		const settings = await configure(selected);
		expect(settings.accountIds).toHaveLength(selected.length);
		expect(settings.accountIds).toEqual(expect.arrayContaining(selected));
		await deliver(makeMail({ target: source }));
		for (const target of [directInbox, otherSource, outlookSource]) {
			mockPost(200, { id: jobId, status: 'submitted' });
			await deliver(makeMail({ target }));
		}
		expect((await jobs()).map(job => job.account_id).sort()).toEqual(selected.toSorted());
		const { records } = await otpSmsService.history(c.env);
		expect(records.map(job => job.mailbox).sort()).toEqual(['other@gmail.com', 'recipient@outlook.com', 'sms-direct@example.com']);
		await expect(configure([Number.MAX_SAFE_INTEGER])).rejects.toMatchObject({ code: 400 });
	});

	it('cancels removed mailbox tasks and keeps pending tasks for mailboxes still selected', async () => {
		await configure([source.accountId, otherSource.accountId]);
		for (const target of [source, otherSource]) {
			mockPost(503, {});
			await deliver(makeMail({ target }));
		}
		await configure([otherSource.accountId]);
		await configure([source.accountId, otherSource.accountId]);
		await c.env.db.prepare('UPDATE otp_sms_job SET next_at = 0').run();
		mockPost(200, { id: jobId, status: 'submitted' });
		await otpSmsService.processDue(c.env);
		expect(await jobs()).toEqual(expect.arrayContaining([
			expect.objectContaining({ account_id: source.accountId, state: 'cancelled' }),
			expect.objectContaining({ account_id: otherSource.accountId, state: 'submitted' })
		]));
	});

	it('migrates the old single-source setup and history without re-adding an unselected source', async () => {
		await c.env.db.batch([
			c.env.db.prepare('DELETE FROM otp_sms_mailbox'),
			c.env.db.prepare("UPDATE otp_sms_setting SET source_id = ?, revision = 'legacy' WHERE id = 1").bind(source.sourceId),
			c.env.db.prepare(`INSERT INTO otp_sms_job (job_key, source_id, email_id, revision, masked_phone, state, created_at, expires_at, next_at)
				VALUES ('legacy-job', ?, 123, 'legacy', '••••8000', 'submitted', 1, 2, 0)`).bind(source.sourceId)
		]);
		await dbInit.v5_3DB(c);
		expect(await otpSmsService.settings(c.env)).toMatchObject({ enabled: true, phone: '+8613800138000', accountIds: [source.accountId] });
		expect((await jobs())[0]).toMatchObject({ job_key: 'legacy-job', account_id: source.accountId, revision: 'legacy:', state: 'submitted' });
		await configure([]);
		await dbInit.v5_3DB(c);
		expect((await otpSmsService.settings(c.env)).accountIds).toEqual([]);
		expect((await jobs())[0].revision).toBe('legacy:');
	});

	it('replays the same idempotency key and payload after a gateway failure', async () => {
		const requests = [];
		mockPost(503, {}, request => requests.push(request));
		await deliver(makeMail());
		const [job] = await jobs();
		expect(job).toMatchObject({ state: 'pending', detail: 'http_503' });
		await c.env.db.batch([
			c.env.db.prepare('UPDATE otp_sms_job SET next_at = 0'),
			c.env.db.prepare("UPDATE email SET text = 'Your verification code is: 012345.' WHERE email_id = ?").bind(job.email_id)
		]);
		mockPost(200, { id: jobId, status: 'submitted' }, request => requests.push(request));
		await otpSmsService.processDue(c.env);
		expect((await jobs())[0].state).toBe('submitted');
		expect(requests.map(request => new Headers(request.headers).get('idempotency-key'))).toEqual([job.job_key, job.job_key]);
		expect(requests[0].body).toBe(requests[1].body);
	});

	it('saves custom rules, forwards their code and still checks email authentication and the allowlist', async () => {
		const rule = { sender: 'code@issuer.example', field: 'body', template: 'Your access PIN is {code}' };
		expect((await configure([source.accountId], { rules: [rule] })).rules).toEqual([rule]);
		expect((await configure([source.accountId], { rules: undefined })).rules).toEqual([rule]);
		await expect(configure([source.accountId], { rules: [{ ...rule, template: 'No placeholder' }] })).rejects.toMatchObject({ code: 400 });
		const body = 'Your access PIN is 055012. It expires in 60 seconds.';
		await deliver(makeMail({ body, authFirst: 'mx.cloudflare.net; dmarc=fail header.from=issuer.example' }));
		await configure([source.accountId], { rules: [rule], senders: 'other.example' });
		await deliver(makeMail({ body }));
		expect(await jobs()).toHaveLength(0);
		await configure([source.accountId], { rules: [rule] });
		mockPost(200, { id: jobId, status: 'failed' }, request => {
			expect(JSON.parse(request.body).text).toBe('【YeeMail】issuer.example 验证码 055012');
		});
		await deliver(makeMail({ body }));
		const [record] = (await otpSmsService.history(c.env)).records;
		expect(record.state).toBe('failed');
		expect(await otpSmsService.historyContent(c.env, record.id)).toEqual({ text: '【YeeMail】issuer.example 验证码 055012' });
	});

	it('cancels pending jobs after a phone change and lets the admin send a test', async () => {
		mockPost(503, {});
		await deliver(makeMail());
		await configure([source.accountId], { enabled: false, phone: '+14155550100', senders: '' });
		await c.env.db.prepare('UPDATE otp_sms_job SET next_at = 0').run();
		await otpSmsService.processDue(c.env);
		expect((await jobs())[0].state).toBe('cancelled');
		mockPost(202, { id: jobId, status: 'queued' }, request => {
			expect(JSON.parse(request.body)).toEqual({ to: '+14155550100', text: '【YeeMail】短信转发测试成功。' });
		});
		await otpSmsService.process(c.env, await otpSmsService.enqueueTest(c.env));
		await expect(otpSmsService.enqueueTest(c.env)).rejects.toMatchObject({ code: 429 });
		expect((await jobs()).find(job => job.email_id === 0)).toMatchObject({ state: 'accepted', masked_phone: '••••0100' });
	});
});

describe('budgeted OTP detection', () => {
	const body = 'Enter 012345 as your temporary key. Support reference 771122.';
	let originalSettings;
	let run;
	const decisions = () => c.env.db.prepare('SELECT * FROM otp_detection').all().then(r => r.results);
	async function aiSettings(overrides) {
		await c.env.kv.put(KvConst.SETTING, JSON.stringify({ ...originalSettings, aiProvider: 'workers_ai', aiInboundSwitch: 1, ...overrides }));
	}
	beforeEach(async () => {
		originalSettings = await c.env.kv.get(KvConst.SETTING, { type: 'json' });
		await aiSettings({});
		await c.env.db.batch(['otp_detection', 'otp_ai_request'].map(table => c.env.db.prepare('DELETE FROM ' + table)));
		run = vi.fn(async () => ({ response: '{"pick":"A"}', usage: { prompt_tokens: 60, completion_tokens: 7, total_tokens: 67 } }));
		c.env.ai = { run };
	});
	afterEach(async () => {
		delete c.env.ai;
		await c.env.kv.put(KvConst.SETTING, JSON.stringify(originalSettings));
		await configure([source.accountId], { mode: 'rules' });
	});

	it('records one trial decision without sending and exposes a scoped preview', async () => {
		await configure([source.accountId], { mode: 'trial' });
		const messageId = crypto.randomUUID();
		await deliver(makeMail({ body, messageId }));
		await deliver(makeMail({ body, messageId }));
		expect(run).toHaveBeenCalledTimes(1);
		const request = run.mock.calls[0][1];
		expect(request.max_tokens).toBe(16);
		expect(JSON.stringify(request.messages)).toContain('[A]');
		expect(JSON.stringify(request.messages)).not.toMatch(/012345|771122|issuer\.example/);
		expect(await jobs()).toHaveLength(0);
		const [entry] = await decisions();
		expect(entry).toMatchObject({ reason: 'trial_match', pick: 'A' });
		const preview = await otpSmsService.preview(c.env, { emailId: entry.email_id, ai: true });
		expect(preview).toMatchObject({ reason: 'uncertain', result: { pick: 'A' } });
		expect(run).toHaveBeenCalledTimes(1);
		expect(await otpSmsService.diagnostics(c.env, 'Sign-in')).toMatchObject({ budget: { calls: 1, tokens: 67 }, counts: [{ reason: 'trial_match', count: 1 }] });
		await configure([otherSource.accountId]);
		await expect(otpSmsService.preview(c.env, { emailId: entry.email_id })).rejects.toMatchObject({ code: 404 });
	});

	it('sends one validated AI decision and replays its SMS on gateway retry', async () => {
		await configure([source.accountId], { mode: 'assist' });
		mockPost(503, {});
		await deliver(makeMail({ body }));
		const [job] = await jobs();
		expect(job).toMatchObject({ detection_method: 'ai', state: 'pending', sms_text: '【YeeMail】issuer.example 验证码 012345' });
		expect(run.mock.calls[0][1]).toMatchObject({ reasoning_effort: 'none', chat_template_kwargs: { enable_thinking: false } });
		await c.env.db.prepare('UPDATE otp_sms_job SET next_at = 0').run();
		mockPost(200, { id: jobId, status: 'submitted' });
		await otpSmsService.processDue(c.env);
		expect((await jobs())[0].state).toBe('submitted');
		expect(run).toHaveBeenCalledTimes(1);
	});

	it('accepts fenced JSON returned by chat models', async () => {
		await configure([source.accountId], { mode: 'assist' });
		run.mockResolvedValue({ response: '```json\n{"pick": "A"}\n```' });
		mockPost(200, { id: jobId, status: 'submitted' });
		await deliver(makeMail({ body }));
		expect((await jobs())[0]).toMatchObject({ detection_method: 'ai', state: 'submitted' });
	});

	it('retries a failed result from the diagnostic preview', async () => {
		await configure([source.accountId], { mode: 'assist' });
		run.mockResolvedValueOnce({ response: '' });
		await deliver(makeMail({ body }));
		const [entry] = await decisions();
		expect(entry.reason).toBe('ai_failed');
		run.mockResolvedValueOnce({ response: '{"pick":"A"}' });
		const preview = await otpSmsService.preview(c.env, { emailId: entry.email_id, ai: true });
		expect(preview.result).toMatchObject({ reason: 'matched', pick: 'A' });
		expect(run).toHaveBeenCalledTimes(2);
		expect(await jobs()).toHaveLength(0);
	});

	it('shares the scheduled inbound analysis without a dedicated call', async () => {
		await aiSettings({ aiInboundSwitch: 0 });
		run.mockResolvedValue({ response: JSON.stringify({ category: 'security', otp_code: '012345', summary: 'Login' }) });
		await configure([source.accountId], { mode: 'assist' });
		mockPost(200, { id: jobId, status: 'submitted' });
		await deliver(makeMail({ body }));
		expect((await jobs())[0]).toMatchObject({ detection_method: 'inbound_ai' });
		expect(run).toHaveBeenCalledTimes(1);
		expect((await otpSmsService.settings(c.env)).budget.calls).toBe(0);
	});

	it('rejects an invalid pick, skips untrusted and expired mail and enforces both budgets', async () => {
		await configure([source.accountId], { mode: 'assist' });
		await deliver(makeMail({ body, age: 370 }));
		await deliver(makeMail({ body, authFirst: 'mx.cloudflare.net; dmarc=fail header.from=issuer.example' }));
		expect(run).not.toHaveBeenCalled();
		run.mockResolvedValue({ response: '{"pick":"B"}' });
		await deliver(makeMail({ body }));
		expect((await decisions()).some(row => row.reason === 'no_pick')).toBe(true);
		const insert = c.env.db.prepare("INSERT INTO otp_ai_request(job_key,day,tokens) VALUES (?, date('now'), ?)");
		await insert.bind('token-limit', 6990).run();
		await deliver(makeMail({ body }));
		await c.env.db.prepare('DELETE FROM otp_ai_request').run();
		await c.env.db.batch(Array.from({ length: 20 }, (_, i) => insert.bind('limit-' + i, 1)));
		await deliver(makeMail({ body }));
		expect((await decisions()).filter(row => row.reason === 'quota')).toHaveLength(2);
		expect(run).toHaveBeenCalledTimes(1);
		expect(await jobs()).toHaveLength(0);
	});
});
