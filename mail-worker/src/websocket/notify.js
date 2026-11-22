// 全部邮件页共用的 Durable Object 名；个人收件箱用 userId。
export const ALL_EMAIL_HUB = 'all-email';

// 新邮件入库后推送：有 userId 则通知该用户收件箱；始终通知全部邮件通道。
// 无人收件时 userId 为 0，没有个人收件箱，只推全部邮件。
// 失败不影响收信，用 waitUntil 挂到当前 Worker 生命周期。
export function notifyMailWs(env, ctx, emailRow) {
	if (!env?.ws) {
		return;
	}

	const payload = {
		type: 'new_message',
		emailId: emailRow?.emailId,
		accountId: emailRow?.accountId,
		userId: emailRow?.userId || 0
	};

	const tasks = [];
	if (emailRow?.userId) {
		tasks.push(env.ws.getByName(String(emailRow.userId)).notify(payload));
	}
	tasks.push(env.ws.getByName(ALL_EMAIL_HUB).notify(payload));

	const task = Promise.all(tasks).catch(err => {
		console.error('ws notify failed', err);
	});

	if (ctx && typeof ctx.waitUntil === 'function') {
		ctx.waitUntil(task);
	} else {
		void task;
	}
}

// 入站 AI 分析完成后只补推给邮件所属用户，前端据此无刷新补全摘要/风险/验证码。
export function notifyEmailAiWs(env, payload, ctx) {
	if (!env?.ws || !payload?.userId || !payload?.emailId) {
		return;
	}

	const message = {
		type: 'email_ai_updated',
		emailId: payload.emailId,
		userId: payload.userId,
		meta: payload.meta || null
	};

	const task = env.ws.getByName(String(payload.userId)).notify(message).catch(err => {
		console.error('ws ai notify failed', err);
	});

	if (ctx && typeof ctx.waitUntil === 'function') {
		ctx.waitUntil(task);
	} else {
		void task;
	}

	return task;
}

// 代收来源收到「转发确认信」：只推给来源所属用户，前端向导据此实时刷出确认信卡片。
export function notifyForwardVerifyWs(env, ctx, payload) {
	if (!env?.ws || !payload?.userId) {
		return;
	}

	const message = {
		type: 'source_verify_received',
		sourceId: payload.sourceId,
		accountId: payload.accountId,
		emailId: payload.emailId,
		userId: payload.userId,
		verification: payload.verification || null
	};

	const task = env.ws.getByName(String(payload.userId)).notify(message).catch(err => {
		console.error('ws forward verify notify failed', err);
	});

	if (ctx && typeof ctx.waitUntil === 'function') {
		ctx.waitUntil(task);
	} else {
		void task;
	}

	return task;
}

// Hono 请求里取 executionCtx 再推送（站内互发走 HTTP，没有独立的 email handler ctx）。
export function notifyMailWsFromContext(c, emailRow) {
	let ctx;
	try {
		ctx = c.executionCtx;
	} catch {
		ctx = undefined;
	}
	notifyMailWs(c.env, ctx, emailRow);
}

// 主动断开某个用户的实时连接（登出/封禁/改权/删号后调用）。
export async function closeUserSockets(env, userId) {
	if (!env?.ws || !userId) {
		return;
	}

	try {
		await env.ws.getByName(String(userId)).closeAll();
	} catch (e) {
		console.error('ws close user failed', e);
	}
}

// 全部邮件 hub 是共享的，无法按用户区分；权限变更时整体断开，客户端重连会重新鉴权。
export async function closeAllEmailSockets(env) {
	if (!env?.ws) {
		return;
	}

	try {
		await env.ws.getByName(ALL_EMAIL_HUB).closeAll();
	} catch (e) {
		console.error('ws close all-email failed', e);
	}
}

// 会话失效时统一处理：个人收件箱 + 全部邮件通道都断开。
export async function closeUserSessions(env, userId) {
	await Promise.all([
		closeUserSockets(env, userId),
		closeAllEmailSockets(env)
	]);
}
