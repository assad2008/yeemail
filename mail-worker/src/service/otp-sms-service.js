import { accountConst, emailConst, forwardSourceConst, isDel, userConst } from '../const/entity-const';
import BizError from '../error/biz-error';
import { t } from '../i18n/i18n';
import { detectOtp, inboxOtpEnabled, isOtpRuleSender, isTrustedOtpDelivery, matchesOtpMailbox, normalizeOtpRules, otpSmsGatewayConfig, readOtpMail } from '../utils/otp-sms';

import { otpBudget, resolveOtp } from './ai/otp-ai';
import settingService from './setting-service';
import aiProvider from './ai/ai-provider';

const MODES = ['rules', 'trial', 'assist'];
const TEST_TEXT = '【YeeMail】短信转发测试成功。';
const POLL_SECONDS = 60;
const DELIVERY_POLL_SECONDS = 300;
const DELIVERY_WINDOW = 86400;
const HISTORY_RETENTION = 7 * 86400;
const HISTORY_PAGE_SIZE = 10;
const GATEWAY_JOB_ID = /^out_[0-9a-f]{32}$/;
const GATEWAY_STATES = new Set(['queued', 'waiting_network', 'sending', 'submitted', 'partial', 'failed', 'expired', 'unknown']);
const DELIVERY_STATES = new Set(['unconfirmed', 'partial', 'failed', 'delivered']);
const GATEWAY_HOLDS = new Set(['clock_unknown', 'original_sim', 'searching']);
const MAILBOXES = `SELECT a.account_id, a.user_id, a.email, a.name, a.kind, f.source_id, f.source_email,
	f.display_name, f.status, m.revision AS mailbox_revision
	FROM account a JOIN user u ON u.user_id = a.user_id
	LEFT JOIN forward_source f ON f.account_id = a.account_id AND f.user_id = a.user_id AND f.is_del = ${isDel.NORMAL}
	LEFT JOIN otp_sms_mailbox m ON m.account_id = a.account_id
	WHERE a.is_del = ${isDel.NORMAL} AND u.is_del = ${isDel.NORMAL} AND u.status = ${userConst.status.NORMAL}
	AND u.email = ? AND (a.kind = ${accountConst.kind.NORMAL} OR (
		a.kind = ${accountConst.kind.FORWARD} AND lower(a.email) = lower(f.receive_email) AND f.source_email <> ''
	))`;

const clock = () => Math.floor(Date.now() / 1000);
const lower = value => String(value || '').trim().toLowerCase();
const masked = phone => `••••${phone.slice(-4)}`;

async function jobKey(parts) {
	const bytes = new TextEncoder().encode(JSON.stringify(parts));
	const digest = await crypto.subtle.digest('SHA-256', bytes);
	return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

function normalizeSenders(value) {
	if (typeof value !== 'string' || value.length > 4000) throw new BizError(t('otpSmsInvalidSenders'), 400);
	const senders = [...new Set(lower(value).split(/[\s,，;；]+/).filter(Boolean))].sort();
	if (senders.length > 30 || !senders.every(isOtpRuleSender)) {
		throw new BizError(t('otpSmsInvalidSenders'), 400);
	}
	return senders.join(',');
}

function allowedSender(senders, address) {
	const from = lower(address);
	const domain = from.split('@')[1];
	if (!domain || from.split('@').length !== 2 || from === 'forwarding-noreply@google.com') return '';
	return !senders || senders.split(',').some(sender => sender === from || sender === domain) ? domain : '';
}

function mailboxActive(mailbox) {
	return mailbox.kind === accountConst.kind.NORMAL || mailbox.status === forwardSourceConst.status.ACTIVE;
}

function settingFor(env) {
	// SELECT *：新增列还没执行 /init 时，设置页仍能正常打开。
	return env.db.prepare('SELECT * FROM otp_sms_setting WHERE id = 1').first();
}

function insertSms(env, entry, code, method) {
	const domain = entry.sender.split('@')[1];
	const text = `【YeeMail】${domain.length <= 40 ? domain + ' ' : ''}验证码 ${code}`;
	return env.db.prepare(`INSERT INTO otp_sms_job (job_key, source_id, account_id, email_id, revision,
		masked_phone, mailbox, sender, created_at, expires_at, next_at, sms_text, detection_method)
		SELECT ?, ?, m.account_id, ?, ?, ?, ?, ?, ?, ?, unixepoch(), ?, ? FROM otp_sms_setting s
		JOIN otp_sms_mailbox m ON m.account_id = ? WHERE s.id = 1 AND s.enabled = 1
		AND s.revision || ':' || m.revision = ? AND unixepoch() < ?
		AND EXISTS (SELECT 1 FROM otp_detection d WHERE d.job_key = ? AND d.email_id = ? AND d.lease_until = ?)
		ON CONFLICT(job_key) DO NOTHING`).bind(entry.key, entry.sourceId, entry.emailId, entry.revision, masked(entry.phone),
			entry.mailbox, entry.sender, entry.created, entry.expires, text, method, entry.accountId, entry.revision, entry.expires, entry.key, entry.emailId, entry.lease ?? 0);
}

async function gatewayRequest(gateway, { id, key, phone, text }) {
	const headers = { Authorization: `Bearer ${gateway.key}` };
	if (gateway.accessId) {
		headers['CF-Access-Client-Id'] = gateway.accessId;
		headers['CF-Access-Client-Secret'] = gateway.accessSecret;
	}
	if (!id) {
		headers['Content-Type'] = 'application/json';
		headers['Idempotency-Key'] = key;
	}
	try {
		const response = await fetch(id ? `${gateway.outbox}/${id}` : gateway.outbox, {
			method: id ? 'GET' : 'POST', headers, redirect: 'manual', signal: AbortSignal.timeout(6000),
			body: id ? undefined : JSON.stringify({ to: phone, text })
		});
		const payload = await response.json().catch(() => null);
		const code = payload?.error?.code || payload?.code || (typeof payload?.error === 'string' ? payload.error : '');
		const modemError = /^\+(CMS|CME) ERROR:\s*(\d{1,4})$/.exec(code);
		const safeCode = modemError ? `${modemError[1]}_${modemError[2]}` : (/^[A-Z][A-Z0-9_]{1,63}$/.test(code) ? code : '');
		const accessDenied = /\/cdn-cgi\/access\//i.test(response.headers.get('Location') || '')
			|| (!payload && [401, 403].includes(response.status) && response.headers.has('CF-Ray'));
		const deliveryFailure = Array.isArray(payload?.parts)
			? payload.parts.find(part => part?.delivery === 'delivery_failed')?.delivery_code : null;
		return {
			status: response.status, id: payload?.id, state: payload?.status,
			detail: accessDenied ? 'gateway_access_denied' : safeCode,
			retryAfter: Number(response.headers.get('Retry-After')) || 0,
			hold: GATEWAY_HOLDS.has(payload?.hold_reason) ? payload.hold_reason : '',
			delivery: DELIVERY_STATES.has(payload?.delivery_status) ? payload.delivery_status : '',
			deliveryCode: Number.isInteger(deliveryFailure) && deliveryFailure >= 0 && deliveryFailure <= 255 ? deliveryFailure : null
		};
	} catch {
		return { status: 0 };
	}
}

function finish(env, job, state, detail = '', gatewayId = job.gateway_id, nextAt = 0, delivery = job.delivery_status, deliveryCode = job.delivery_code) {
	return env.db.prepare(`UPDATE otp_sms_job SET state = ?, detail = ?, gateway_id = ?, next_at = ?, delivery_status = ?, delivery_code = ?
		WHERE job_key = ? AND attempts = ?`).bind(state, detail, gatewayId, nextAt, delivery, deliveryCode, job.job_key, job.attempts).run();
}

async function markForwardedRead(env, job) {
	if (!job.email_id) return;
	try {
		const setting = await env.db.prepare('SELECT mark_read FROM otp_sms_setting WHERE id = 1').first();
		if (setting?.mark_read !== 1) return;
		await env.db.prepare(`UPDATE email SET unread = ?
			WHERE email_id = ? AND unread = ? AND is_del = ?`)
			.bind(emailConst.unread.READ, job.email_id, emailConst.unread.UNREAD, isDel.NORMAL).run();
	} catch {
		// 已读标记失败不能影响短信发送结果。
	}
}

async function recordGatewayJob(env, job, reply) {
	const now = clock();
	const state = GATEWAY_STATES.has(reply.state) ? reply.state : '';
	if (['queued', 'waiting_network', 'sending', ''].includes(state)) {
		return finish(env, job, 'accepted', reply.hold || state, reply.id, now + POLL_SECONDS);
	}
	const delivery = reply.delivery || job.delivery_status || (state === 'submitted' ? 'unconfirmed' : '');
	const deliveryDeadline = job.created_at + DELIVERY_WINDOW;
	const awaitingDelivery = state === 'submitted' && ['unconfirmed', 'partial'].includes(delivery) && now < deliveryDeadline;
	const nextAt = awaitingDelivery ? Math.min(now + DELIVERY_POLL_SECONDS, deliveryDeadline) : 0;
	const detail = reply.detail || reply.hold || ({
		expired: 'gateway_expired', partial: 'gateway_partial', failed: 'gateway_failed', unknown: 'gateway_unconfirmed'
	})[state] || '';
	const result = await finish(env, job, state, detail, reply.id, nextAt, delivery, reply.deliveryCode ?? job.delivery_code);
	// 网关已受理（submitted/partial）才标记已读，避免受理前的失败被误标。
	if (['submitted', 'partial'].includes(state) && delivery !== 'failed') await markForwardedRead(env, job);
	return result;
}

const otpSmsService = {
	async settings(env) {
		const [setting, mailboxes, budget, aiSettings] = await Promise.all([
			settingFor(env),
			env.db.prepare(`${MAILBOXES} ORDER BY a.kind, lower(COALESCE(f.source_email, a.email)), a.account_id`).bind(env.admin).all(),
			otpBudget(env), settingService.query({ env })
		]);
		const { gateway, error } = otpSmsGatewayConfig(env);
		return {
			mode: setting?.detection_mode || 'rules', markRead: setting?.mark_read === 1, budget, aiReady: aiProvider.isConfigured(aiSettings, env),
			ready: Boolean(gateway), gatewayProblem: error || '', enabled: setting?.enabled === 1,
			phone: setting?.phone || '', senders: setting?.senders || '', rules: JSON.parse(setting?.rules || '[]'),
			accountIds: mailboxes.results.filter(mailbox => mailbox.mailbox_revision !== null).map(mailbox => mailbox.account_id),
			mailboxes: mailboxes.results.map(mailbox => ({
				accountId: mailbox.account_id, address: mailbox.source_email || mailbox.email, receiveEmail: mailbox.email,
				name: mailbox.display_name || mailbox.name, active: mailboxActive(mailbox)
			}))
		};
	},

	async history(env, page = 1) {
		const cutoff = clock() - HISTORY_RETENTION;
		const { total } = await env.db.prepare('SELECT count(*) AS total FROM otp_sms_job WHERE created_at >= ?')
			.bind(cutoff).first();
		const currentPage = Math.min(page, Math.max(1, Math.ceil(total / HISTORY_PAGE_SIZE)));
		const { results } = await env.db.prepare(`SELECT j.rowid AS id, j.email_id, j.state, j.detail, j.masked_phone,
			j.created_at, j.delivery_status, j.delivery_code, j.detection_method,
			COALESCE(NULLIF(j.mailbox, ''), NULLIF(f.source_email, ''), a.email, '') AS mailbox,
			COALESCE(NULLIF(j.sender, ''), e.send_email, '') AS sender
			FROM otp_sms_job j
			LEFT JOIN account a ON a.account_id = j.account_id
			LEFT JOIN forward_source f ON f.source_id = j.source_id
			LEFT JOIN email e ON e.email_id = j.email_id
			WHERE j.created_at >= ? ORDER BY j.created_at DESC, j.rowid DESC LIMIT ? OFFSET ?`)
			.bind(cutoff, HISTORY_PAGE_SIZE, (currentPage - 1) * HISTORY_PAGE_SIZE).all();
		return { records: results, total, page: currentPage, pageSize: HISTORY_PAGE_SIZE };
	},

	async historyContent(env, id) {
		const record = await env.db.prepare('SELECT sms_text AS text FROM otp_sms_job WHERE rowid = ? AND created_at >= ?')
			.bind(id, clock() - HISTORY_RETENTION).first();
		return { text: record?.text ?? null };
	},

	async save(env, { enabled, phone, senders, accountIds, rules, mode, markRead } = {}) {
		if (mode !== undefined && !MODES.includes(mode)) throw new BizError(t('otpSmsInvalidRules'), 400);
		if (markRead !== undefined && typeof markRead !== 'boolean') throw new BizError(t('otpSmsInvalidMarkRead'), 400);
		if (typeof enabled !== 'boolean' || typeof phone !== 'string') throw new BizError(t('otpSmsInvalidPhone'), 400);
		phone = phone.trim().replace(/[ ()-]/g, '');
		if (/^1\d{10}$/.test(phone)) phone = `+86${phone}`;
		if ((phone || enabled) && !/^\+[1-9]\d{6,14}$/.test(phone)) throw new BizError(t('otpSmsInvalidPhone'), 400);
		senders = normalizeSenders(senders);
		const customRules = rules === undefined ? undefined : normalizeOtpRules(rules);
		if (customRules === null) throw new BizError(t('otpSmsInvalidRules'), 400);
		const { error } = otpSmsGatewayConfig(env);
		if (enabled && error) throw new BizError(t(error), 409);
		if (!Array.isArray(accountIds) || accountIds.some(id => !Number.isSafeInteger(id) || id < 1)) {
			throw new BizError(t('otpSmsInvalidMailboxes'), 400);
		}
		const uniqueIds = [...new Set(accountIds)];
		const selected = JSON.stringify(uniqueIds);
		const { results } = await env.db.prepare(`${MAILBOXES} AND a.account_id IN (SELECT value FROM json_each(?))`)
			.bind(env.admin, selected).all();
		if (results.length !== uniqueIds.length) throw new BizError(t('otpSmsInvalidMailboxes'), 400);

		// 保留继续监听邮箱的版本，移除后重新添加会生成新版本，已经取消监听的旧任务不会恢复。
		await env.db.batch([
			env.db.prepare(`INSERT INTO otp_sms_setting (id, source_id, phone, senders, enabled, revision, rules, detection_mode, mark_read)
				VALUES (1, 0, ?, ?, ?, ?, COALESCE(?, (SELECT rules FROM otp_sms_setting WHERE id = 1), '[]'),
					COALESCE(?, (SELECT detection_mode FROM otp_sms_setting WHERE id = 1), 'rules'),
					COALESCE(?, (SELECT mark_read FROM otp_sms_setting WHERE id = 1), 0))
				ON CONFLICT(id) DO UPDATE SET
					phone = excluded.phone, senders = excluded.senders, enabled = excluded.enabled, rules = excluded.rules,
					detection_mode = excluded.detection_mode, mark_read = excluded.mark_read,
					revision = CASE WHEN otp_sms_setting.phone = excluded.phone
						AND otp_sms_setting.senders = excluded.senders AND otp_sms_setting.enabled = excluded.enabled
						AND otp_sms_setting.rules = excluded.rules AND otp_sms_setting.detection_mode = excluded.detection_mode
						THEN otp_sms_setting.revision ELSE excluded.revision END`)
				.bind(phone, senders, Number(enabled), crypto.randomUUID(), customRules ? JSON.stringify(customRules) : null, mode ?? null,
					markRead === undefined ? null : Number(markRead)),
			env.db.prepare('DELETE FROM otp_sms_mailbox WHERE account_id NOT IN (SELECT value FROM json_each(?))').bind(selected),
			env.db.prepare(`INSERT OR IGNORE INTO otp_sms_mailbox (account_id, revision)
				SELECT account_id, ? FROM (${MAILBOXES} AND a.account_id IN (SELECT value FROM json_each(?)))`)
				.bind(crypto.randomUUID(), env.admin, selected)
		]);
		return this.settings(env);
	},

	async diagnostics(env, query = '') {
		const scope = `FROM email e JOIN (${MAILBOXES} AND m.account_id IS NOT NULL) box
			ON e.account_id = box.account_id AND e.user_id = box.user_id
			LEFT JOIN otp_detection d ON d.email_id = e.email_id
			WHERE e.is_del = ? AND e.status = ?`;
		const term = String(query).trim().slice(0, 120);
		const [list, summary, budget] = await Promise.all([
			env.db.prepare(`SELECT e.email_id AS id, e.subject, e.send_email AS sender, COALESCE(box.source_email,box.email) AS mailbox,
				d.reason, d.pick ${scope} AND (? = '' OR instr(lower(e.subject || ' ' || e.send_email),lower(?)) > 0 OR e.email_id = ?)
				ORDER BY e.email_id DESC LIMIT 40`).bind(env.admin, isDel.NORMAL, emailConst.status.RECEIVE, term, term, Number.isSafeInteger(Number(term)) ? Number(term) : 0).all(),
			env.db.prepare(`SELECT d.reason, COUNT(*) AS count FROM otp_detection d
				JOIN (${MAILBOXES} AND m.account_id IS NOT NULL) box ON box.account_id = d.account_id
				WHERE d.created_at >= ? GROUP BY d.reason ORDER BY count DESC`).bind(env.admin, clock() - HISTORY_RETENTION).all(),
			otpBudget(env)
		]);
		return { emails: list.results, counts: summary.results, budget };
	},

	async preview(env, { emailId, ai = false } = {}) {
		if (!Number.isSafeInteger(emailId) || emailId <= 0 || typeof ai !== 'boolean') throw new BizError(t('otpSmsInvalidMailboxes'), 400);
		const row = await env.db.prepare(`SELECT e.*, box.email AS box_email, box.source_id, d.job_key, d.sender AS trusted_sender,
			d.reason, d.pick AS stored_pick, d.method AS stored_method FROM email e
			JOIN (${MAILBOXES} AND m.account_id IS NOT NULL) box ON box.account_id = e.account_id AND box.user_id = e.user_id
			LEFT JOIN otp_detection d ON d.email_id = e.email_id
			WHERE e.email_id = ? AND e.is_del = ? AND e.status = ?`)
			.bind(env.admin, emailId, isDel.NORMAL, emailConst.status.RECEIVE).first();
		if (!row) throw new BizError(t('otpSmsInvalidMailboxes'), 404);
		const setting = await settingFor(env);
		const sender = lower(row.send_email);
		const detection = detectOtp(row, JSON.parse(setting.rules), sender);
		const candidates = detection.candidates.map(({ code, locations }, i) => {
			const loc = locations[0];
			const line = detection.fields[loc.field];
			const before = line.slice(Math.max(0, loc.start - 35), loc.start).split(/[.!?。！？\n]/).at(-1).trimStart();
			const template = before.trim() && !/\d|[{}]/.test(before) ? before + '{code}' : '';
			return { id: 'ABC'[i] || '', code, field: loc.field === 'alternative' ? 'body' : loc.field, start: loc.start, template, excluded: locations.some(item => item.excluded) };
		});
		const eligible = detection.reason === 'uncertain' && sender === row.trusted_sender && Boolean(allowedSender(setting.senders, sender))
			&& !['running','waiting'].includes(row.reason) && matchesOtpMailbox(row.to_email, row.box_email, Boolean(row.source_id));
		let result = { reason: row.reason || '', pick: row.stored_pick || '', method: row.stored_method || '' };
		if (ai && eligible && !result.pick) {
			result = await resolveOtp(env, { detection, key: row.job_key, userId: row.user_id, sender, emailId, replay: true });
		}
		return { reason: detection.reason, code: detection.code || '', candidates, sender, aiEligible: eligible, result };
	},

	async enqueueTest(env) {
		const setting = await settingFor(env);
		if (!setting?.phone) throw new BizError(t('otpSmsInvalidPhone'), 400);
		const { error } = otpSmsGatewayConfig(env);
		if (error) throw new BizError(t(error), 409);
		const now = clock();
		const key = await jobKey(['yeemail-otp-test', env.admin, crypto.randomUUID()]);
		const inserted = await env.db.prepare(`INSERT INTO otp_sms_job
			(job_key, source_id, email_id, revision, masked_phone, created_at, expires_at, next_at)
			SELECT ?, 0, 0, ?, ?, ?, ?, ? WHERE NOT EXISTS (
				SELECT 1 FROM otp_sms_job WHERE email_id = 0 AND created_at > ?
			) RETURNING job_key`).bind(key, setting.revision, masked(setting.phone), now, now + 180, now, now - 60).first();
		if (!inserted) throw new BizError(t('otpSmsTestLimited'), 429);
		return key;
	},

	async completeInbound(env, { forwardSource, account, user, message, mail, row }) {
		if ((forwardSource && forwardSource.status !== forwardSourceConst.status.ACTIVE)
			|| !account || account.isDel !== isDel.NORMAL || user?.email !== env.admin || user?.isDel !== isDel.NORMAL
			|| user.status !== userConst.status.NORMAL || !otpSmsGatewayConfig(env).gateway) return null;
		const sender = lower(mail.from?.address);
		const domain = sender.split('@')[1];
		if (!domain || !isTrustedOtpDelivery(message, mail, account, forwardSource, domain)) return null;
		const setting = await env.db.prepare(`SELECT s.phone, s.senders, s.rules, s.detection_mode, s.revision || ':' || m.revision AS revision
			FROM otp_sms_setting s JOIN otp_sms_mailbox m ON m.account_id = ? WHERE s.id = 1 AND s.enabled = 1`)
			.bind(account.accountId).first();
		if (!setting || !allowedSender(setting.senders, sender)) return null;
		const otp = detectOtp(row, JSON.parse(setting.rules), sender);
		const now = clock();
		const originalTime = Math.floor(Date.parse(mail.date) / 1000);
		const expires = (Number.isFinite(originalTime) ? Math.min(originalTime, now) : now) + otp.ttl;
		const identity = row.messageId?.trim() || [row.subject, row.text, row.content];
		const [scope, inboxId] = forwardSource ? ['yeemail-otp', forwardSource.sourceId] : ['yeemail-otp-account', account.accountId];
		const key = await jobKey([scope, env.admin, inboxId, sender, identity]);

		let reason = otp.reason;
		if (expires <= now) reason = 'expired';
		else if (reason === 'uncertain' && setting.detection_mode !== 'rules') reason = 'waiting';
		const entry = { key, emailId: row.emailId, sourceId: forwardSource?.sourceId || 0, accountId: account.accountId,
			revision: setting.revision, phone: setting.phone, mailbox: forwardSource?.sourceEmail || account.email, sender, created: now, expires };
		const statements = [
			env.db.prepare('UPDATE email SET status = ?, is_del = ? WHERE email_id = ?')
				.bind(emailConst.status.RECEIVE, isDel.NORMAL, row.emailId),
			env.db.prepare(`INSERT INTO otp_detection(job_key, email_id, account_id, sender, revision, created_at, expires_at, reason)
				VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(job_key) DO NOTHING`)
				.bind(key, row.emailId, account.accountId, sender, setting.revision, now, expires, reason)
		];
		if (otp.code && reason !== 'expired') statements.push(insertSms(env, entry, otp.code, otp.reason));
		const [, decision, inserted] = await env.db.batch(statements);
		return { row: { ...row, status: emailConst.status.RECEIVE, isDel: isDel.NORMAL },
			key: inserted?.meta.changes ? key : '', detectKey: decision.meta.changes && reason === 'waiting' ? key : '' };
	},

	async inspectPending(env, key, inbound) {
		const record = await env.db.prepare(`UPDATE otp_detection SET reason = 'running', lease_until = unixepoch() + 30
			WHERE job_key = ? AND (reason = 'waiting' OR (reason = 'running' AND lease_until < unixepoch())) AND expires_at > unixepoch() RETURNING *`).bind(key).first();
		if (!record) return;
		const end = (reason, method = '', pick = '') => env.db.prepare(`UPDATE otp_detection SET reason = ?, method = ?, pick = ?
			WHERE job_key = ? AND reason = 'running' AND lease_until = ?`).bind(reason, method, pick, key, record.lease_until);
		try {
			const [mailbox, setting] = await Promise.all([
				env.db.prepare(`${MAILBOXES} AND a.account_id = ?`).bind(env.admin, record.account_id).first(), settingFor(env)
			]);
			if (!mailbox || !mailboxActive(mailbox) || !setting?.enabled || !['assist', 'trial'].includes(setting.detection_mode)
				|| record.revision !== setting.revision + ':' + mailbox.mailbox_revision || !allowedSender(setting.senders, record.sender)) {
				return await end('settings_changed').run();
			}
			const row = await env.db.prepare(`SELECT subject, text, content, send_email, to_email FROM email
				WHERE email_id = ? AND account_id = ? AND user_id = ? AND is_del = ? AND status = ?`)
				.bind(record.email_id, record.account_id, mailbox.user_id, isDel.NORMAL, emailConst.status.RECEIVE).first();
			if (!row || lower(row.send_email) !== record.sender || !matchesOtpMailbox(row.to_email, mailbox.email, Boolean(mailbox.source_id))) {
				return await end('excluded').run();
			}
			const detection = detectOtp(row, JSON.parse(setting.rules), record.sender);
			if (detection.reason !== 'uncertain') return await end('no_match').run();
			const timeoutMs = Math.min(5000, record.expires_at * 1000 - Date.now());
			if (timeoutMs <= 0) return await end('expired').run();
			const outcome = await resolveOtp(env, { detection, key, emailId: record.email_id, userId: mailbox.user_id,
				sender: record.sender, inbound, timeoutMs });
			if (clock() >= record.expires_at) return await end('expired').run();
			if (!outcome.code) return await end(outcome.reason, outcome.method).run();
			if (setting.detection_mode === 'trial') return await end('trial_match', outcome.method, outcome.pick).run();
			const entry = { key, lease: record.lease_until, emailId: record.email_id, accountId: record.account_id, sourceId: mailbox.source_id || 0,
				revision: record.revision, phone: setting.phone, mailbox: mailbox.source_email || mailbox.email, sender: record.sender,
				created: record.created_at, expires: record.expires_at };
			const statements = [insertSms(env, entry, outcome.code, outcome.method),
				env.db.prepare(`UPDATE otp_detection SET reason = CASE WHEN EXISTS(SELECT 1 FROM otp_sms_job WHERE job_key = ?)
					THEN 'matched' ELSE 'settings_changed' END, method = ?, pick = ? WHERE job_key = ? AND reason = 'running' AND lease_until = ?`)
					.bind(key, outcome.method, outcome.pick, key, record.lease_until)];
			const aiSettings = await settingService.query({ env });
			if (inboxOtpEnabled(aiSettings.aiCode, aiSettings.aiCodeFilter, { from: { address: record.sender } })) {
				statements.push(env.db.prepare(`UPDATE email SET code = ? WHERE email_id = ? AND code = ''
					AND EXISTS (SELECT 1 FROM otp_sms_job WHERE job_key = ? AND email_id = ?)`)
					.bind(outcome.code, record.email_id, key, record.email_id));
			}
			const [created] = await env.db.batch(statements);
			if (created.meta.changes) await this.process(env, key);
		} catch {
			await end('ai_failed').run();
		}
	},

	async process(env, key) {
		const now = clock();
		const job = await env.db.prepare(`UPDATE otp_sms_job SET attempts = attempts + 1, next_at = ?
			WHERE job_key = ? AND next_at <= ?
			AND (state IN ('pending', 'accepted') OR (state = 'submitted' AND next_at > 0)) RETURNING *`)
			.bind(now + 30, key, now).first();
		if (!job) return;
		const { gateway, error } = otpSmsGatewayConfig(env);
		if (job.gateway_id) {
			if (job.state === 'accepted' && now >= job.expires_at + 900) {
				const detail = ['queued', 'waiting_network', 'sending', ...GATEWAY_HOLDS].includes(job.detail)
					? 'gateway_status_unavailable' : job.detail || 'gateway_status_unavailable';
				return finish(env, job, 'unknown', detail);
			}
			const reply = gateway ? await gatewayRequest(gateway, { id: job.gateway_id }) : null;
			if (reply?.status === 200 && reply.id === job.gateway_id && GATEWAY_STATES.has(reply.state)) {
				return recordGatewayJob(env, job, reply);
			}
			const detail = error || reply?.detail || (reply?.status && reply.status !== 200 ? `http_${reply.status}` : 'gateway_status_unavailable');
			if (job.state === 'submitted') {
				const deadline = job.created_at + DELIVERY_WINDOW;
				const retryAt = now < deadline ? Math.min(now + DELIVERY_POLL_SECONDS, deadline) : 0;
				return finish(env, job, 'submitted', detail, job.gateway_id, retryAt, job.delivery_status || 'unconfirmed');
			}
			return finish(env, job, 'accepted', detail, job.gateway_id, now + POLL_SECONDS);
		}
		if (now >= job.expires_at) {
			const uncertain = job.detail === 'gateway_unconfirmed' || (job.attempts > 1 && !job.detail);
			return finish(env, job, uncertain ? 'unknown' : 'expired', job.detail || (uncertain ? 'gateway_unconfirmed' : 'code_expired'));
		}
		const [mailbox, setting] = await Promise.all([
			job.email_id ? env.db.prepare(`${MAILBOXES} AND a.account_id = ?`).bind(env.admin, job.account_id).first() : null,
			settingFor(env)
		]);
		const revision = job.email_id ? `${setting?.revision}:${mailbox?.mailbox_revision}` : setting?.revision;
		if (!setting || revision !== job.revision || (job.email_id && (!setting.enabled || !mailbox || !mailboxActive(mailbox)))) {
			return finish(env, job, 'cancelled', 'setting_changed');
		}
		if (!gateway) return finish(env, job, 'failed', error);
		let text = job.sms_text ?? TEST_TEXT;
		if (job.email_id) {
			const row = await env.db.prepare(`SELECT subject, text, content, send_email, to_email FROM email
				WHERE email_id = ? AND account_id = ? AND user_id = ? AND status = ? AND is_del = ?`)
				.bind(job.email_id, mailbox.account_id, mailbox.user_id, emailConst.status.RECEIVE, isDel.NORMAL).first();
			const domain = row && allowedSender(setting.senders, row.send_email);
			if (!domain || (job.sender && lower(row.send_email) !== job.sender) || !matchesOtpMailbox(row.to_email, mailbox.email, Boolean(mailbox.source_id))) {
				return finish(env, job, 'cancelled', 'email_unavailable');
			}
			if (job.sms_text === null) {
				const otp = readOtpMail(row, JSON.parse(setting.rules), lower(row.send_email));
				if (!otp) return finish(env, job, 'cancelled', 'email_unavailable');
				text = `【YeeMail】${domain.length <= 40 ? `${domain} ` : ''}验证码 ${otp.code}`;
			}
		}
		if (clock() >= job.expires_at) return finish(env, job, 'expired', 'code_expired');
		if (job.sms_text === null) {
			const saved = await env.db.prepare('UPDATE otp_sms_job SET sms_text = ? WHERE job_key = ? AND attempts = ? AND sms_text IS NULL')
				.bind(text, key, job.attempts).run();
			if (!saved.meta.changes) return;
		}
		// 超时后重放同一个键和请求体。网关会回原任务，避免创建第二条短信。
		const reply = await gatewayRequest(gateway, { key, phone: setting.phone, text });
		if ([200, 202].includes(reply.status) && GATEWAY_JOB_ID.test(reply.id || '')) return recordGatewayJob(env, job, reply);
		if (reply.status >= 300 && reply.status < 500 && ![408, 429].includes(reply.status)) {
			return finish(env, job, 'failed', reply.detail || `http_${reply.status}`);
		}
		const detail = [429, 503, 507].includes(reply.status) ? reply.detail || `http_${reply.status}` : 'gateway_unconfirmed';
		const delay = Math.max(Math.min(job.attempts * 30, 60), reply.retryAfter || 0);
		return finish(env, job, 'pending', detail, '', Math.min(job.expires_at, clock() + delay));
	},

	async processDue(env) {
		const now = clock();
		await env.db.prepare(`UPDATE otp_detection SET reason = 'expired' WHERE reason IN ('waiting','running') AND expires_at <= ?`).bind(now).run();
		const waiting = await env.db.prepare("SELECT job_key FROM otp_detection WHERE reason = 'waiting' OR (reason = 'running' AND lease_until < unixepoch()) ORDER BY expires_at LIMIT 10").all();
		await Promise.allSettled(waiting.results.map(row => this.inspectPending(env, row.job_key)));
		const due = await env.db.prepare(`SELECT job_key FROM otp_sms_job
			WHERE next_at <= ? AND (state IN ('pending', 'accepted') OR (state = 'submitted' AND next_at > 0))
			ORDER BY CASE WHEN state = 'submitted' THEN 1 ELSE 0 END, next_at LIMIT 20`).bind(now).all();
		for (const { job_key } of due.results) {
			try {
				await this.process(env, job_key);
			} catch {
				console.error('验证码短信任务处理失败');
			}
		}
		await env.db.batch([
			env.db.prepare('DELETE FROM otp_sms_job WHERE created_at < ?').bind(now - HISTORY_RETENTION),
			env.db.prepare('DELETE FROM otp_detection WHERE created_at < ?').bind(now - HISTORY_RETENTION),
			env.db.prepare("DELETE FROM otp_ai_request WHERE day < date('now','-7 days')")
		]);
	}
};

export default otpSmsService;
