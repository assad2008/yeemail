import settingService from '../setting-service';
import aiProvider from './ai-provider';
import aiRepo from './ai-repo';
import aiQuota from './ai-quota';
import { parseStrictJson } from './ai-parser';
import { isExcluded } from './ai-inbound';
import { aiActionConst, aiSwitchConst } from '../../const/ai-const';
import { verifiedOtp } from '../../utils/otp-sms';

export const OTP_LIMITS = { calls: 20, tokens: 7000, input: 320, output: 16 };
const IDS = ['A', 'B', 'C'];
const SYSTEM = 'Pick the login credential in the data. Reply only {"pick":"A"} using its ID, or {"pick":null} if unsure.';
// Only these context words may leave the Worker. Names, reference values and arbitrary mail instructions are dropped.
const CONTEXT = /\b(?:verify|verification|finish|sign|signing|log|logging|in|authenticate|identity|activate|device|enter|use|type|your|the|as|temporary|key|token|passcode|password|pin|code|access|unlock|continue|account|request|support|reference|order|ticket|number|old|previous|expired|new|current|expires|valid|minutes|backup|recovery|do|not|share)\b|验证码|验证|登录|登入|身份|输入|临时|口令|密钥|本次|旧码|过期|订单|客服|参考|编号|激活|设备|请勿|使用/gi;
const words = value => (value.match(CONTEXT) || []).join(' ');

export function otpMessages(detection) {
	if (detection.reason !== 'uncertain') return null;
	const lines = [];
	const subject = words(detection.fields.subject).slice(0, 35);
	if (subject) lines.push(subject);
	for (const [i, candidate] of detection.candidates.entries()) {
		const loc = candidate.locations.find(item => !item.excluded);
		if (!loc) continue;
		const field = detection.fields[loc.field];
		const left = words(field.slice(Math.max(0, loc.start - 55), loc.start).split(/[.!?。！？\n]/).at(-1)).split(' ').slice(-6).join(' ');
		const right = words(field.slice(loc.end, loc.end + 55).split(/[.!?。！？\n]/)[0]).split(' ').slice(0, 6).join(' ');
		if (!left && !right && !subject) return null;
		lines.push(`${left} [${IDS[i]}] ${right}`.trim());
	}
	const data = lines.join('\n');
	// One token per UTF-8 byte plus room for chat wrappers is a conservative input allowance.
	if (new TextEncoder().encode(SYSTEM + data).length + 40 > OTP_LIMITS.input) return null;
	return [{ role: 'system', content: SYSTEM }, { role: 'user', content: data }];
}

async function reserve(env, key, day) {
	const allocation = OTP_LIMITS.input + OTP_LIMITS.output;
	return env.db.prepare(`INSERT INTO otp_ai_request(job_key, day, tokens)
		SELECT ?, ?, ? WHERE (SELECT COUNT(*) FROM otp_ai_request WHERE day = ?) < ?
		AND (SELECT COALESCE(SUM(tokens), 0) FROM otp_ai_request WHERE day = ?) + ? <= ?
		ON CONFLICT(job_key) DO NOTHING RETURNING job_key`)
		.bind(key, day, allocation, day, OTP_LIMITS.calls, day, allocation, OTP_LIMITS.tokens).first();
}

export async function otpBudget(env) {
	const { calls, tokens } = await env.db.prepare('SELECT COUNT(*) AS calls, COALESCE(SUM(tokens),0) AS tokens FROM otp_ai_request WHERE day = ?')
		.bind(aiQuota.dayKey()).first();
	return { calls, tokens, callLimit: OTP_LIMITS.calls, tokenLimit: OTP_LIMITS.tokens };
}

function selection(detection, code, method) {
	const confirmed = verifiedOtp(detection, code);
	const index = detection.candidates.findIndex(item => item.code === confirmed);
	return index < 0 ? { reason: 'no_pick', method } : { reason: 'matched', code: confirmed, pick: IDS[index], method };
}

export async function resolveOtp(env, { detection, key, userId, sender, emailId, inbound, replay = false, timeoutMs = 5000 }) {
	const c = { env };
	const setting = await settingService.query(c);
	if (isExcluded(setting, { from: { address: sender } })) return { reason: 'excluded' };
	if (!aiProvider.isConfigured(setting, env)) return { reason: 'ai_unavailable' };
	if (!replay && Number(setting.aiInboundSwitch) === aiSwitchConst.OPEN) {
		let timer;
		try {
			const result = inbound
				? await Promise.race([inbound, new Promise(resolve => { timer = setTimeout(() => resolve(null), timeoutMs); })])
				: await env.db.prepare('SELECT otp_code AS otpCode FROM email_ai WHERE email_id = ?').bind(emailId).first();
			return selection(detection, result?.otpCode, 'inbound_ai');
		} finally { clearTimeout(timer); }
	}
	const messages = otpMessages(detection);
	if (!messages) return { reason: 'context_limit' };
	const day = aiQuota.dayKey();
	const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify([key, detection.fields])));
	const fingerprint = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
	// 诊断页的手动测试要真正重试上次失败/未选中的结果，而不是回放缓存。
	if (replay) {
		await env.db.prepare("DELETE FROM otp_ai_request WHERE job_key = ? AND pick = '' AND reason IN ('ai_failed', 'no_pick')")
			.bind(key).run();
	}
	if (!await reserve(env, key, day)) {
		const used = await env.db.prepare('SELECT fingerprint, pick, reason FROM otp_ai_request WHERE job_key = ?').bind(key).first();
		if (used?.fingerprint === fingerprint && used.reason) {
			return used.pick ? selection(detection, detection.candidates[IDS.indexOf(used.pick)]?.code, 'ai') : { reason: used.reason, method: 'ai' };
		}
		return { reason: used ? 'already_checked' : 'quota' };
	}
	let reply;
	let outcome = { reason: 'ai_failed', method: 'ai' };
	const started = Date.now();
	try {
		// Text JSON avoids the OpenAI-compatible adapter's response_format retry.
		// 关闭推理模型的思考过程：16 token 的输出上限不够它先写 reasoning。
		reply = await aiProvider.chatJson(c, {
			tier: 'fast', messages, temperature: 0, maxTokens: OTP_LIMITS.output, timeoutMs, jsonMode: false, disableReasoning: true
		});
		const parsed = parseStrictJson(reply.text);
		const pick = typeof parsed?.pick === 'string' ? parsed.pick.trim().toUpperCase() : '';
		if (parsed && Object.keys(parsed).length === 1 && Object.hasOwn(parsed, 'pick')
			&& (parsed.pick === null || IDS.includes(pick))) {
			outcome = parsed.pick === null
				? { reason: 'no_pick', method: 'ai' }
				: selection(detection, detection.candidates[IDS.indexOf(pick)]?.code, 'ai');
		}
	} catch { /* Keep the reservation when the provider may have received the request. */ }
	const usage = reply?.usage;
	const booked = usage && !usage.estimated && usage.totalTokens > 0 ? usage.totalTokens : OTP_LIMITS.input + OTP_LIMITS.output;
	await env.db.prepare('UPDATE otp_ai_request SET tokens = ?, fingerprint = ?, pick = ?, reason = ? WHERE job_key = ?')
		.bind(booked, fingerprint, outcome.pick || '', outcome.reason, key).run();
	await aiRepo.upsertUsage(c, { userId, day, action: aiActionConst.OTP_DETECTION, provider: reply?.provider || setting.aiProvider,
		model: reply?.model || setting.aiFastModel, requestCount: 1, successCount: Number(outcome.reason !== 'ai_failed'),
		failCount: Number(outcome.reason === 'ai_failed'), promptTokens: usage?.promptTokens, completionTokens: usage?.completionTokens,
		totalTokens: usage?.totalTokens || OTP_LIMITS.input + OTP_LIMITS.output, estimatedCount: Number(!usage || usage.estimated),
		latencyMsSum: Date.now() - started }).catch(() => {});
	return outcome;
}
