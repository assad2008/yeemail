import { accountConst, emailConst, forwardSourceConst, isDel, userConst } from '../const/entity-const';
import BizError from '../error/biz-error';
import { t } from '../i18n/i18n';
import { isOtpRuleSender, isTrustedOtpDelivery, matchesOtpMailbox, normalizeOtpRules, otpSmsGatewayConfig, readOtpMail } from '../utils/otp-sms';

const TEST_TEXT = '【YeeMail】短信转发测试成功。';
const POLL_SECONDS = 60;
const DELIVERY_POLL_SECONDS = 300;
const DELIVERY_WINDOW = 86400;
const HISTORY_RETENTION = 7 * 86400;
const HISTORY_PAGE_SIZE = 20;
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
	return env.db.prepare('SELECT phone, senders, enabled, revision, rules FROM otp_sms_setting WHERE id = 1').first();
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

function recordGatewayJob(env, job, reply) {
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
	return finish(env, job, state, detail, reply.id, nextAt, delivery, reply.deliveryCode ?? job.delivery_code);
}

const otpSmsService = {
	async settings(env) {
		const [setting, mailboxes] = await Promise.all([
			settingFor(env),
			env.db.prepare(`${MAILBOXES} ORDER BY a.kind, lower(COALESCE(f.source_email, a.email)), a.account_id`).bind(env.admin).all()
		]);
		const { gateway, error } = otpSmsGatewayConfig(env);
		return {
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
			j.created_at, j.delivery_status, j.delivery_code,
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

	async save(env, { enabled, phone, senders, accountIds, rules } = {}) {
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
			env.db.prepare(`INSERT INTO otp_sms_setting (id, source_id, phone, senders, enabled, revision, rules)
				VALUES (1, 0, ?, ?, ?, ?, COALESCE(?, (SELECT rules FROM otp_sms_setting WHERE id = 1), '[]'))
				ON CONFLICT(id) DO UPDATE SET
					phone = excluded.phone, senders = excluded.senders, enabled = excluded.enabled, rules = excluded.rules,
					revision = CASE WHEN otp_sms_setting.phone = excluded.phone
						AND otp_sms_setting.senders = excluded.senders AND otp_sms_setting.enabled = excluded.enabled
						AND otp_sms_setting.rules = excluded.rules
						THEN otp_sms_setting.revision ELSE excluded.revision END`)
				.bind(phone, senders, Number(enabled), crypto.randomUUID(), customRules ? JSON.stringify(customRules) : null),
			env.db.prepare('DELETE FROM otp_sms_mailbox WHERE account_id NOT IN (SELECT value FROM json_each(?))').bind(selected),
			env.db.prepare(`INSERT OR IGNORE INTO otp_sms_mailbox (account_id, revision)
				SELECT account_id, ? FROM (${MAILBOXES} AND a.account_id IN (SELECT value FROM json_each(?)))`)
				.bind(crypto.randomUUID(), env.admin, selected)
		]);
		return this.settings(env);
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
		const setting = await env.db.prepare(`SELECT s.phone, s.senders, s.rules, s.revision || ':' || m.revision AS revision
			FROM otp_sms_setting s JOIN otp_sms_mailbox m ON m.account_id = ? WHERE s.id = 1 AND s.enabled = 1`)
			.bind(account.accountId).first();
		if (!setting || !allowedSender(setting.senders, sender)) return null;
		const otp = readOtpMail(row, JSON.parse(setting.rules), sender);
		if (!otp) return null;
		const now = clock();
		const originalTime = Math.floor(Date.parse(mail.date) / 1000);
		const expires = (Number.isFinite(originalTime) ? Math.min(originalTime, now) : now) + otp.ttl;
		if (expires <= now) return null;
		const identity = row.messageId?.trim() || [row.subject, row.text, row.content];
		const [scope, inboxId] = forwardSource ? ['yeemail-otp', forwardSource.sourceId] : ['yeemail-otp-account', account.accountId];
		const key = await jobKey([scope, env.admin, inboxId, sender, identity]);

		// 邮件可见状态和通知任务一起提交；即刻发送中断时，定时任务仍能取到通知。
		const [, inserted] = await env.db.batch([
			env.db.prepare('UPDATE email SET status = ?, is_del = ? WHERE email_id = ?')
				.bind(emailConst.status.RECEIVE, isDel.NORMAL, row.emailId),
			env.db.prepare(`INSERT INTO otp_sms_job (job_key, source_id, account_id, email_id, revision, masked_phone,
				mailbox, sender, created_at, expires_at, next_at)
				SELECT ?, ?, m.account_id, ?, ?, ?, ?, ?, ?, ?, ? FROM otp_sms_setting s
				JOIN otp_sms_mailbox m ON m.account_id = ? WHERE s.id = 1 AND s.enabled = 1 AND s.revision || ':' || m.revision = ?
				ON CONFLICT(job_key) DO NOTHING`).bind(key, forwardSource?.sourceId || 0, row.emailId, setting.revision,
					masked(setting.phone), forwardSource?.sourceEmail || account.email, sender, now, expires, now, account.accountId, setting.revision)
		]);
		return { row: { ...row, status: emailConst.status.RECEIVE, isDel: isDel.NORMAL }, key: inserted.meta.changes ? key : '' };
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
			if (!domain || !matchesOtpMailbox(row.to_email, mailbox.email, Boolean(mailbox.source_id))) {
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
		await env.db.prepare('DELETE FROM otp_sms_job WHERE created_at < ?').bind(clock() - HISTORY_RETENTION).run();
	}
};

export default otpSmsService;
