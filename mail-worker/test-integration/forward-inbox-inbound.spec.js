import { describe, expect, it, beforeAll } from 'vitest';
import { env, createExecutionContext, waitOnExecutionContext } from 'cloudflare:test';
import { and, eq } from 'drizzle-orm';
import { dbInit } from '../src/init/init.js';
import { email as emailHandler } from '../src/email/email.js';
import orm from '../src/entity/orm.js';
import account from '../src/entity/account.js';
import user from '../src/entity/user.js';
import emailEntity from '../src/entity/email.js';
import mailRule from '../src/entity/mail-rule.js';
import forwardSourceService from '../src/service/forward-source-service.js';

// 收信管道的集成测试：真实 D1（miniflare）+ 真实 PostalMime 解析 + 假的 EmailEvent。
// 覆盖：状态检查、发件人还原、Reply-To、确认信识别、防环、严格校验、规则回环跳过。

function makeContext() {
	const store = new Map();
	return {
		env,
		req: { header: name => (name === 'x-init-secret' ? env.jwt_secret : '') },
		set: (key, value) => store.set(key, value),
		get: key => store.get(key),
		text: value => value,
		json: value => value
	};
}

function base64Utf8(value) {
	const bytes = new TextEncoder().encode(String(value));
	let binary = '';
	for (const byte of bytes) {
		binary += String.fromCharCode(byte);
	}
	return btoa(binary);
}

function buildMime({ from, to, subject, body, headers = [] }) {
	const lines = [
		`From: ${from}`,
		`To: ${to}`,
		`Subject: =?UTF-8?B?${base64Utf8(subject)}?=`,
		`Message-ID: <${crypto.randomUUID()}@test.local>`,
		'MIME-Version: 1.0',
		'Content-Type: text/plain; charset=utf-8',
		'Content-Transfer-Encoding: 8bit'
	];
	for (const [key, value] of headers) {
		lines.push(`${key}: ${value}`);
	}
	lines.push('', body);
	return lines.join('\r\n');
}

function fakeMessage({ from, to, mime }) {
	const calls = { forwarded: [], rejected: null };
	return {
		raw: mime,
		to,
		from,
		headers: new Headers(),
		forward: async address => {
			calls.forwarded.push(address);
		},
		setReject: reason => {
			calls.rejected = reason;
		},
		calls
	};
}

async function deliver(message) {
	const ctx = createExecutionContext();
	await emailHandler(message, env, ctx);
	await waitOnExecutionContext(ctx);
}

async function rowsOf(accountId) {
	return orm({ env }).select().from(emailEntity).where(eq(emailEntity.accountId, accountId)).all();
}

const c = () => makeContext();
const db = () => orm({ env });

let userId = 0;
let mainAccountId = 0;
let gmailSource = null;
let qqSource = null;

beforeAll(async () => {
	await dbInit.init(c());

	const userRow = await db().insert(user).values({
		email: 'owner@example.com',
		password: 'test-hash',
		salt: 'test-salt'
	}).returning().get();
	userId = userRow.userId;

	const accountRow = await db().insert(account).values({
		email: 'owner@example.com',
		userId,
		name: 'owner'
	}).returning().get();
	mainAccountId = accountRow.accountId;
});

describe('forwarded inbox receive pipeline', () => {
	it('creates forward sources bound to kind=1 accounts', async () => {
		gmailSource = await forwardSourceService.create(c(), {
			provider: 'gmail',
			sourceEmail: 'me@gmail.com',
			displayName: 'Main Gmail',
			domain: 'example.com',
			replyAccountId: mainAccountId
		}, userId);

		expect(gmailSource.receiveEmail).toMatch(/^in-gmail-[a-z0-9]{8}@example\.com$/);
		expect(gmailSource.status).toBe('pending');

		const accountRow = await db().select().from(account)
			.where(eq(account.accountId, gmailSource.accountId)).get();
		expect(accountRow.kind).toBe(1);
		expect(accountRow.email).toBe(gmailSource.receiveEmail);

		qqSource = await forwardSourceService.create(c(), {
			provider: 'qq',
			sourceEmail: 'me@qq.com',
			domain: 'example.com'
		}, userId);
		expect(qqSource.receiveEmail).toMatch(/^in-qq-[a-z0-9]{8}@example\.com$/);
	});

	it('restores the real sender and stores Reply-To for standard forwarding', async () => {
		const mime = buildMime({
			from: 'GitHub <billing@github.com>',
			to: gmailSource.sourceEmail,
			subject: 'Your invoice is ready',
			body: 'Thanks for your payment.',
			headers: [
				['Delivered-To', gmailSource.receiveEmail],
				['Reply-To', 'support@github.com']
			]
		});

		const message = fakeMessage({ from: 'bounce@srs.example', to: gmailSource.receiveEmail, mime });
		await deliver(message);

		expect(message.calls.rejected).toBeNull();

		const rows = await rowsOf(gmailSource.accountId);
		expect(rows).toHaveLength(1);
		const row = rows[0];
		expect(row.sendEmail).toBe('billing@github.com');
		expect(row.name).toBe('GitHub');
		expect(row.replyTo).toBe('support@github.com');
		expect(row.toEmail).toBe(gmailSource.receiveEmail);
		expect(row.userId).toBe(userId);
		expect(row.threadKey).toBeTruthy();
		expect(row.headers).toContain('delivered-to');

		// pending 来源收到首封常规邮件后自动转 active
		const updated = await forwardSourceService.selectByAccountId({ env }, gmailSource.accountId);
		expect(updated.status).toBe('active');
		expect(updated.receivedCount).toBe(1);
		expect(updated.lastReceivedAt).toBeTruthy();
	});

	it('detects the forwarding confirmation mail and records verify_email_id', async () => {
		const mime = buildMime({
			from: 'QQ Mail <noreply@qq.com>',
			to: qqSource.sourceEmail,
			subject: '自动转发确认',
			body: '确认码：654321\n请在 24 小时内完成验证。',
			headers: [['Delivered-To', qqSource.receiveEmail]]
		});

		const message = fakeMessage({ from: 'noreply@qq.com', to: qqSource.receiveEmail, mime });
		await deliver(message);

		const rows = await rowsOf(qqSource.accountId);
		expect(rows).toHaveLength(1);

		const updated = await forwardSourceService.selectByAccountId({ env }, qqSource.accountId);
		expect(updated.status).toBe('pending');
		expect(updated.verifyEmailId).toBe(rows[0].emailId);
		expect(updated.receivedCount).toBe(1);
	});

	it('drops mail silently when the source is paused', async () => {
		await forwardSourceService.update(c(), {
			sourceId: gmailSource.sourceId,
			status: 'paused'
		}, userId);

		const before = (await rowsOf(gmailSource.accountId)).length;
		const mime = buildMime({
			from: 'news@corp.com',
			to: gmailSource.sourceEmail,
			subject: 'Paused delivery',
			body: 'Should be dropped.',
			headers: [['Delivered-To', gmailSource.receiveEmail]]
		});

		const message = fakeMessage({ from: 'news@corp.com', to: gmailSource.receiveEmail, mime });
		await deliver(message);

		// 静默丢弃：不入库、也不退信（避免外部邮箱自动关闭转发）
		expect(message.calls.rejected).toBeNull();
		expect((await rowsOf(gmailSource.accountId)).length).toBe(before);

		await forwardSourceService.update(c(), {
			sourceId: gmailSource.sourceId,
			status: 'active'
		}, userId);
	});

	it('rejects looped mail carrying our own forward hop header', async () => {
		const before = (await rowsOf(gmailSource.accountId)).length;
		const mime = buildMime({
			from: 'news@corp.com',
			to: gmailSource.sourceEmail,
			subject: 'Loop',
			body: 'Should be dropped.',
			headers: [
				['Delivered-To', gmailSource.receiveEmail],
				['X-CloudMail-Forward-Hop', gmailSource.receiveEmail]
			]
		});

		const message = fakeMessage({ from: 'news@corp.com', to: gmailSource.receiveEmail, mime });
		await deliver(message);

		expect((await rowsOf(gmailSource.accountId)).length).toBe(before);
	});

	it('enforces strict source matching only when enabled', async () => {
		await forwardSourceService.update(c(), {
			sourceId: gmailSource.sourceId,
			strictMatch: 1
		}, userId);

		const before = (await rowsOf(gmailSource.accountId)).length;
		// 直接投递到专属地址的垃圾信：头里完全没有原邮箱地址
		const mime = buildMime({
			from: 'spam@random.example',
			to: gmailSource.receiveEmail,
			subject: 'Direct spam',
			body: 'No mention of the original mailbox.',
			headers: [['Delivered-To', gmailSource.receiveEmail]]
		});

		const message = fakeMessage({ from: 'spam@random.example', to: gmailSource.receiveEmail, mime });
		await deliver(message);

		expect(message.calls.rejected).toBe('Forwarding source mismatch');
		expect((await rowsOf(gmailSource.accountId)).length).toBe(before);

		// 命中来源地址时照常入库
		const okMime = buildMime({
			from: 'billing@github.com',
			to: gmailSource.sourceEmail,
			subject: 'Strict match ok',
			body: 'Forwarded from me@gmail.com',
			headers: [['Delivered-To', gmailSource.receiveEmail]]
		});
		const okMessage = fakeMessage({ from: 'billing@github.com', to: gmailSource.receiveEmail, mime: okMime });
		await deliver(okMessage);
		expect((await rowsOf(gmailSource.accountId)).length).toBe(before + 1);

		await forwardSourceService.update(c(), {
			sourceId: gmailSource.sourceId,
			strictMatch: 0
		}, userId);
	});

	it('skips rule forwarding back to the original external mailbox', async () => {
		await db().insert(mailRule).values({
			userId,
			name: 'forward everything',
			enabled: 1,
			matchType: 'all',
			conditions: JSON.stringify([{ field: 'subject', op: 'contains', value: 'Rule target' }]),
			actions: JSON.stringify([
				{ type: 'forward', value: 'me@gmail.com' },
				{ type: 'forward', value: 'archive@example2.com' }
			]),
			stop: 0,
			sort: 1
		}).run();

		const mime = buildMime({
			from: 'billing@github.com',
			to: gmailSource.sourceEmail,
			subject: 'Rule target mail',
			body: 'Please forward me.',
			headers: [['Delivered-To', gmailSource.receiveEmail]]
		});

		const message = fakeMessage({ from: 'billing@github.com', to: gmailSource.receiveEmail, mime });
		await deliver(message);

		// 回环目标被跳过，其它目标照常转发
		expect(message.calls.forwarded).not.toContain('me@gmail.com');
		expect(message.calls.forwarded).toContain('archive@example2.com');
	});

	it('reuses the existing list and unread APIs for the forwarded account', async () => {
		const { default: emailService } = await import('../src/service/email-service.js');

		const unread = await emailService.unreadCounts({ env }, userId);
		const accountUnread = unread.accounts.find(row => Number(row.accountId) === Number(gmailSource.accountId));
		expect(accountUnread).toBeTruthy();
		expect(accountUnread.unread).toBeGreaterThan(0);

		const listed = await emailService.list(c(), {
			accountId: gmailSource.accountId,
			size: 20,
			full: 1,
			type: 0,
			allReceive: 0,
			archived: 0
		}, userId);

		expect(listed.list.length).toBeGreaterThan(0);
		expect(listed.list.every(row => row.accountId === gmailSource.accountId)).toBe(true);
		expect(listed.list.every(row => row.accountId)).toBe(true);

		// 「全部收取」下代收邮件同样并入，且行上带 accountId 供前端映射来源徽章
		const merged = await emailService.list(c(), {
			accountId: mainAccountId,
			size: 30,
			full: 0,
			type: 0,
			allReceive: 1,
			archived: 0
		}, userId);

		const fromSource = merged.list.find(row => Number(row.accountId) === Number(gmailSource.accountId));
		expect(fromSource).toBeTruthy();
	});

	it('attaches the configured auto label', async () => {		const { default: label } = await import('../src/entity/label.js');
		const { default: emailLabel } = await import('../src/entity/email-label.js');

		const labelRow = await db().insert(label).values({
			userId,
			name: 'Forwarded',
			type: 0,
			color: '#409eff',
			sort: 1
		}).returning().get();

		await forwardSourceService.update(c(), {
			sourceId: gmailSource.sourceId,
			autoLabelId: labelRow.labelId
		}, userId);

		const mime = buildMime({
			from: 'billing@github.com',
			to: gmailSource.sourceEmail,
			subject: 'Label me',
			body: 'Auto label test.',
			headers: [['Delivered-To', gmailSource.receiveEmail]]
		});

		const message = fakeMessage({ from: 'billing@github.com', to: gmailSource.receiveEmail, mime });
		await deliver(message);

		const rows = await rowsOf(gmailSource.accountId);
		const latest = rows[rows.length - 1];
		const link = await db().select().from(emailLabel).where(and(
			eq(emailLabel.emailId, latest.emailId),
			eq(emailLabel.labelId, labelRow.labelId)
		)).get();

		expect(link).toBeTruthy();
	});

	// 删除代收来源但保留历史邮件后：邮件还在（可在「全部收取」查看），
	// 但这个邮箱已经不在侧栏里，未读不能再计入标题/角标，否则数字永远清不掉。
	it('excludes unread mail of a deleted forward source from badge counts', async () => {
		const { default: emailService } = await import('../src/service/email-service.js');

		const before = await emailService.unreadCounts({ env }, userId);
		const beforeRow = before.accounts.find(row => Number(row.accountId) === Number(qqSource.accountId));
		expect(beforeRow?.unread).toBeGreaterThan(0);

		await forwardSourceService.remove(c(), { sourceId: qqSource.sourceId, deleteEmails: 0 }, userId);

		const after = await emailService.unreadCounts({ env }, userId);
		expect(after.accounts.find(row => Number(row.accountId) === Number(qqSource.accountId))).toBeUndefined();
		expect(after.total).toBe(before.total - beforeRow.unread);

		const kept = await rowsOf(qqSource.accountId);
		expect(kept.length).toBeGreaterThan(0);
		expect(kept.some(row => row.unread === 0 && row.isDel === 0)).toBe(true);
	});
});
