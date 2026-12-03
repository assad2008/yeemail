import { settingConst } from '../const/entity-const';
import emailUtils from './email-utils';
const CODE_LABEL = '(?:验证码|验证代码|校验码|动态码|动态密码|安全码|安全代码|确认码|一次性(?:验证码|代码|密码)|(?<![a-z0-9])(?:verification code|security code|passcode|one[- ]?time (?:code|password|passcode)|log[- ]?in code|sign[- ]?in code|auth(?:entication)? code|access code|confirmation code|following code|otp)(?![a-z0-9]))';
const CODE = '([0-9]{3}[ \\t-][0-9]{3}|[a-z0-9]{4,8})';
const CANDIDATE = new RegExp('(?<![a-z0-9_@/-])' + CODE + '(?![a-z0-9_@/-])', 'gi');
const LOGIN_INTENT = /验证码|验证(?:身份|登录)|登录验证|登入|登[录陆]|启用新设备|驗證碼|認証コード|verification|verify|authenticat|sign(?:ing)?[- ]?in|log(?:ging)?[- ]?in|one[- ]?time|new device|passcode|\botp\b/i;
const LOGIN_SUBJECT = /(?:验证|确认|完成|授權|授权).{0,8}(?:登录|登入|身份)|(?:登录|登入).{0,6}(?:验证|确认|代码)|(?:验证码|驗證碼|認証コード)|(?:verify|confirm|complete|finish|authorize).{0,18}(?:sign(?:ing)?[- ]?in|log(?:ging)?[- ]?in|identity)|(?:verification|security|sign[- ]?in|log[- ]?in|one[- ]?time) (?:code|passcode|password)|\botp\b/i;
const OTHER_NUMBER = /(?:\b(?:order|invoice|tracking|parcel|ticket|reference|phone|support ref|account ending|amount|total|postal|zip|year)(?:\s+(?:no|number|id|code))?|订单(?:号|编号)?|运单号|快递单号|取件码|金额|参考号|手机号|工单号|尾号|邮编)\s*(?:is|为|是)?[\s.:#￥$-]*$/i;
const VALUE_SUFFIX = /^\s*(?:年|元|美元|分钟|秒|minutes?\b|seconds?\b|USD\b|CNY\b)/i;
const normalizeCode = value => value.replace(/[ \t-]/g, '');
const CODE_START = '(?<![a-z0-9_-])';
const CODE_END = '(?![a-z0-9_-])';
const CODE_AFTER = new RegExp(`${CODE_LABEL}[ \\t]*(?:(?:is\\b|为|是)[ \\t]*)?:?\\s*["'“‘(\\[【]?\\s*${CODE}${CODE_END}(?![ \\t]*年)`, 'gi');
// 有些模板会在标签后插入一整句说明，再用冒号引出验证码。
const CODE_SENTENCE = new RegExp(`${CODE_LABEL}[^\\n:]{0,180}:\\s*["'“‘(\\[【]?\\s*${CODE}${CODE_END}(?![ \\t]*年)`, 'gi');
const CODE_BEFORE = new RegExp(`${CODE_START}${CODE}${CODE_END}[ \\t]*(?:is (?:your |the )?|[为是][ \\t]*(?:您的?|你的?)?[ \\t]*)${CODE_LABEL}`, 'gi');
const QUOTE_START = /^(?:>|-{2,}\s*(?:Original Message|Forwarded message|原始邮件|转发的?邮件)\s*-{2,}$|Begin forwarded message:|On .{4,180} wrote:|在\s*\d{4}.{0,120}写道:)/im;
const RULE_SENDER = /^(?:[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@)?(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;
const CODE_PLACEHOLDER = '{code}';
const LIFETIME = /(?:有效期\s*[为是:]?\s*|(?:expires (?:in|after)|valid for)\s+)([1-9]\d{0,2})\s*(分钟|秒钟?|minutes?\b|mins?\b|seconds?\b|secs?\b)|([1-9]\d{0,2})\s*(分钟|秒钟?)(?:之?内有效|后失效)/i;

export function isOtpRuleSender(value) {
	return value.length <= 254 && RULE_SENDER.test(value);
}

export function normalizeOtpRules(value) {
	if (!Array.isArray(value) || value.length > 20) return null;
	const rules = [];
	for (const rule of value) {
		if (typeof rule?.sender !== 'string' || typeof rule?.template !== 'string' || !['subject', 'body'].includes(rule.field)) return null;
		const sender = rule.sender.trim().toLowerCase();
		const template = rule.template.normalize('NFKC').trim();
		if (!isOtpRuleSender(sender) || template.length > 160 || template.split(CODE_PLACEHOLDER).length !== 2
			|| !/[\p{L}\p{N}]/u.test(template.replace(CODE_PLACEHOLDER, ''))) return null;
		rules.push({ sender, field: rule.field, template });
	}
	return rules;
}

function literalPattern(value) {
	return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
}

function customPattern(template) {
	const [before, after] = template.split(CODE_PLACEHOLDER);
	const start = !before || /[a-z0-9]/i.test(before[0]) ? CODE_START : '';
	const end = !after || /[a-z0-9]/i.test(after.at(-1)) ? CODE_END : '';
	return new RegExp(`${start}${literalPattern(before)}${CODE}${literalPattern(after)}${end}`, 'gi');
}

function collectCodes(codes, input, pattern) {
	for (const [, code] of input.matchAll(pattern)) {
		if (/\d/.test(code)) codes.add(normalizeCode(code));
	}
}

function authProperty(result, name) {
	const property = result.match(new RegExp(`(?:^|\\s)${name.replace('.', '\\.')}\\s*=\\s*(?:"([^"\\s]+)"|([^\\s"]+))`, 'i'));
	return (property?.[1] || property?.[2] || '').replace(/^<([^<>]+)>$/, '$1').toLowerCase();
}

function headerValues(headers, name) {
	const target = name.toLowerCase();
	const values = [];
	for (const header of headers || []) {
		if (String(header?.key || '').toLowerCase() === target) values.push(String(header?.value ?? ''));
	}
	return values;
}

function headerAddresses(value) {
	return (String(value || '').match(/[^\s<>",;:]+@[^\s<>",;:]+/g) || []).map(address => address.toLowerCase());
}

// Sina 等转发会删掉原始 To/Cc，改用 Resent-From/Resent-To 记录转发双方。
function isResentForward(headers, sourceEmail, receiveEmail) {
	const from = headerValues(headers, 'resent-from').flatMap(headerAddresses);
	const to = headerValues(headers, 'resent-to').flatMap(headerAddresses);
	return from.includes(sourceEmail) && to.includes(String(receiveEmail || '').trim().toLowerCase());
}

function spfPassFor(results, domain) {
	return Boolean(domain) && results.some(value => /^spf\s*=\s*pass(?:\s|$)/.test(value)
		&& emailUtils.getDomain(authProperty(value, 'smtp.mailfrom')) === domain);
}

function dkimPassFor(results, domain) {
	return Boolean(domain) && results.some(value => /^dkim\s*=\s*pass(?:\s|$)/.test(value)
		&& authProperty(value, 'header.d') === domain);
}

export function inboxOtpEnabled(aiCode, aiCodeFilterStr, email) {
	if (aiCode !== settingConst.aiCode.OPEN) {
		return false;
	}

	const filterList = aiCodeFilterStr ? aiCodeFilterStr.split(',').map(item => item.trim().toLowerCase()).filter(Boolean) : [];

	if (filterList.length === 0) {
		return true;
	}

	const fromEmail = (email?.from?.address || '').trim().toLowerCase();
	const fromDomain = emailUtils.getDomain(fromEmail).toLowerCase();

	return filterList.some(item => item === fromEmail || item === fromDomain);
}

export function matchesOtpMailbox(deliveredTo, email, isForwardSource) {
	const recipient = String(deliveredTo || '').toLowerCase();
	const address = email.toLowerCase();
	return recipient === address || (!isForwardSource && emailUtils.getBaseEmail(recipient) === address);
}

export function isTrustedOtpDelivery(message, mail, account, forwardSource, senderDomain) {
	if (!matchesOtpMailbox(message.to, account.email, Boolean(forwardSource))) return false;
	// Cloudflare 作为收信 MX 时，只信任它添加的第一条 Authentication-Results。
	const first = mail.headers?.find(header => header.key === 'authentication-results')?.value;
	if (!first) return false;
	const results = first.toLowerCase().replace(/\((?:[^()\\]|\\.)*\)/g, ' ').split(';').map(value => value.trim());
	if (results.shift() !== 'mx.cloudflare.net') return false;
	const dmarc = results.some(value => /^dmarc\s*=\s*pass(?:\s|$)/.test(value)
		&& authProperty(value, 'header.from') === senderDomain);
	// 很多正常发件域名没有 DMARC 记录（dmarc=none）；只要 DKIM 签名域名与 From 一致，同样可信。
	const dmarcNone = !dmarc && results.some(value => /^dmarc\s*=\s*none(?:\s|$)/.test(value)
		&& authProperty(value, 'header.from') === senderDomain);
	if (!dmarc && !(dmarcNone && dkimPassFor(results, senderDomain))) return false;
	if (!forwardSource) return true;

	const original = String(forwardSource.sourceEmail || '').trim().toLowerCase();
	if (!original || !matchesOtpMailbox(message.to, forwardSource.receiveEmail, true)) return false;
	if (/@(?:gmail|googlemail)\.com$/.test(original)) {
		const accountName = original.match(/^([a-z\d.]+)(?:\+[^@]+)?@/)?.[1];
		if (!accountName) return false;
		const envelope = String(message.from || '').toLowerCase();
		const envelopeDomain = envelope.split('@')[1];
		const name = envelope.split('+', 1)[0];
		const cafAddress = `${name}+caf_=${account.email.toLowerCase().replace('@', '=')}@${envelopeDomain}`;
		return ['gmail.com', 'googlemail.com'].includes(envelopeDomain) && envelope === cafAddress
			&& name.replaceAll('.', '') === accountName.replaceAll('.', '')
			&& results.some(value => /^spf\s*=\s*pass(?:\s|$)/.test(value)
				&& [envelope, envelopeDomain].includes(authProperty(value, 'smtp.mailfrom')));
	}
	if (isResentForward(mail.headers, original, forwardSource.receiveEmail)
		&& spfPassFor(results, emailUtils.getDomain(original))) {
		return true;
	}

	return [...(mail.to || []), ...(mail.cc || [])].some(item => String(item.address || '').toLowerCase() === original);
}

function cleanField(value) {
	return value.normalize('NFKC').split(QUOTE_START, 1)[0]
		.split(/^(?:--\s*|_{4,})$/m, 1)[0]
		.replace(/(?:https?:\/\/|www\.)\S+|\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b/gi, ' ').trim();
}

function mailFields({ subject = '', text = '', html = '', content = '' }) {
	const title = String(subject || '').slice(0, 500).normalize('NFKC').trim();
	if (/^(?:re|fw|fwd|回复|转发)\s*:/i.test(title)
		|| /forwarding (?:confirmation|verification)|confirm forwarding|转发确认|确认.{0,8}转发|转发验证/i.test(title)) return null;
	const markup = html || content;
	const omissions = {};
	const visible = markup ? emailUtils.htmlToText(markup, { excludeQuotes: true, omissions }) : '';
	const fields = { subject: cleanField(title), body: cleanField(visible.slice(0, 7500)) };
	// Hidden/quoted HTML must never reappear through a multipart text alternative.
	if (!omissions.found && !QUOTE_START.test(visible)) {
		const plain = cleanField(emailUtils.formatText(String(text || '').normalize('NFKC')).slice(0, 7500));
		if (!fields.body) fields.body = plain;
		else if (plain && plain !== fields.body) fields.alternative = plain;
	}
	return fields;
}

function candidatesIn(fields) {
	const byCode = new Map();
	for (const [field, value] of Object.entries(fields)) {
		for (const match of value.matchAll(CANDIDATE)) {
			const raw = match[0];
			if (!/\d/.test(raw)) continue;
			const code = normalizeCode(raw);
			const start = match.index;
			const end = start + raw.length;
			const prefix = value.slice(Math.max(0, start - 64), start);
			const suffix = value.slice(end, end + 48);
			const excluded = OTHER_NUMBER.test(prefix) || VALUE_SUFFIX.test(suffix)
				|| /[$€£¥￥]\s*$|\d[.,]$/.test(prefix) || /^\.\d|^,\d{3}(?!\d)/.test(suffix);
			const standalone = !prefix.split('\n').at(-1).trim() && !suffix.split('\n')[0].trim();
			const occurrence = { field, start, end, standalone, excluded };
			if (!byCode.has(code)) byCode.set(code, { code, locations: [] });
			byCode.get(code).locations.push(occurrence);
		}
	}
	return [...byCode.values()];
}

export function detectOtp(mail = {}, rules = [], sender = '') {
	const fields = mailFields(mail);
	if (!fields) return { reason: 'excluded', candidates: [], ttl: 300 };
	const lifetime = Object.values(fields).join('\n').match(LIFETIME);
	const unit = lifetime?.[2] || lifetime?.[4] || '';
	const ttl = Math.min(300, Number(lifetime?.[1] || lifetime?.[3] || 5) * (/^(?:秒|sec)/i.test(unit) ? 1 : 60));
	const candidates = candidatesIn(fields);
	const result = { fields, candidates, ttl };
	const codes = new Set();
	const domain = emailUtils.getDomain(sender);
	for (const rule of rules) {
		if (rule.sender !== sender && rule.sender !== domain) continue;
		for (const field of rule.field === 'body' ? [fields.body, fields.alternative || ''] : [fields.subject]) {
			collectCodes(codes, field, customPattern(rule.template));
		}
	}
	let method = 'custom';
	if (!codes.size) {
		method = 'rule';
		for (const field of Object.values(fields)) {
			for (const pattern of [CODE_AFTER, CODE_BEFORE, CODE_SENTENCE]) collectCodes(codes, field, pattern);
		}
		for (const code of codes) {
			if (!candidates.some(item => item.code === code && item.locations.every(loc => !loc.excluded))) codes.delete(code);
		}
	}
	if (codes.size > 1) return { ...result, reason: 'conflict' };
	if (codes.size === 1) return { ...result, reason: method, code: [...codes][0] };
	const eligible = candidates.filter(item => item.locations.every(loc => !loc.excluded));
	if (eligible.length > 1 && Object.values(fields).some(field =>
		/\b[a-z0-9]*\d[a-z0-9]*\s+(?:or|and)\s+[a-z0-9]*\d[a-z0-9]*\b/i.test(field))) return { ...result, reason: 'conflict' };
	const hasIntent = Object.values(fields).some(field => LOGIN_INTENT.test(field));
	if (!hasIntent || !eligible.length) return { ...result, reason: 'no_match' };
	const standalone = eligible.filter(item => item.locations.some(loc => loc.field !== 'subject' && loc.standalone));
	if (standalone.length > 1 || candidates.length > 3) return { ...result, reason: 'conflict' };
	if (LOGIN_SUBJECT.test(fields.subject) && eligible.length === 1 && standalone.length === 1 && !/^20\d{2}$/.test(standalone[0].code)) {
		return { ...result, reason: 'rule', code: standalone[0].code };
	}
	return { ...result, reason: 'uncertain' };
}

// A model result can select only a candidate found in the current visible email.
export function verifiedOtp(detection, value) {
	if (!value) return '';
	if (detection.code) return detection.code === value ? value : '';
	if (detection.reason !== 'uncertain') return '';
	return detection.candidates.find(item => item.code === value && item.locations.every(loc => !loc.excluded))?.code || '';
}

export function readOtpMail(mail, rules, sender) {
	const { code, ttl } = detectOtp(mail, rules, sender);
	return code ? { code, ttl } : null;
}

export function otpSmsGatewayConfig(env) {
	const key = String(env.OTP_SMS_DEVICE_KEY || '').trim();
	const address = String(env.OTP_SMS_GATEWAY_URL || '').trim();
	const accessId = String(env.OTP_SMS_ACCESS_CLIENT_ID || '').trim();
	const accessSecret = String(env.OTP_SMS_ACCESS_CLIENT_SECRET || '').trim();
	if (!address) return { error: 'otpSmsGatewayUrlMissing' };
	let url;
	try {
		url = new URL(address);
	} catch {
		return { error: 'otpSmsGatewayUrlInvalid' };
	}
	if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
		return { error: 'otpSmsGatewayUrlInvalid' };
	}
	if (!key) return { error: 'otpSmsDeviceKeyMissing' };
	if ((url.hostname.replace(/\.$/, '') === 'sms-api.pubapp.dev' || accessId || accessSecret) && (!accessId || !accessSecret)) {
		return { error: 'otpSmsAccessMissing' };
	}
	const gateway = { key, outbox: `${url.href.replace(/\/+$/, '')}/api/v1/outbox` };
	if (accessId) Object.assign(gateway, { accessId, accessSecret });
	return { gateway };
}
