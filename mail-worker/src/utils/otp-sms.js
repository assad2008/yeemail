import emailUtils from './email-utils';
const CODE_LABEL = '(?:验证码|验证代码|校验码|动态码|动态密码|安全码|安全代码|确认码|一次性(?:验证码|代码|密码)|(?<![a-z0-9])(?:verification code|security code|passcode|one[- ]?time (?:code|password|passcode)|log[- ]?in code|sign[- ]?in code|auth(?:entication)? code|access code|confirmation code|following code|otp)(?![a-z0-9]))';
const CODE = '([a-z0-9]{4,8})';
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
		if (/\d/.test(code)) codes.add(code);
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
	if (!dmarc || !forwardSource) return dmarc;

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

export function readOtpMail({ subject = '', text = '', html = '', content = '' } = {}, rules = [], sender = '') {
	const title = String(subject || '').slice(0, 500).normalize('NFKC').trim();
	if (/^(?:re|fw|fwd|回复|转发)\s*:/i.test(title)
		|| /forwarding (?:confirmation|verification)|confirm forwarding|转发确认|确认.{0,8}转发|转发验证/i.test(title)) return null;
	const markup = html || content;
	const plain = markup ? emailUtils.htmlToText(markup, { excludeQuotes: true }) : emailUtils.formatText(String(text || '').normalize('NFKC'));
	const stripLinks = value => value.replace(/https?:\/\/\S+/gi, ' ');
	const fields = {
		subject: stripLinks(title),
		body: stripLinks(plain.slice(0, 7500).normalize('NFKC').split(QUOTE_START, 1)[0])
	};
	const codes = new Set();
	const domain = emailUtils.getDomain(sender);
	for (const rule of rules) {
		if (rule.sender === sender || rule.sender === domain) {
			collectCodes(codes, fields[rule.field], customPattern(rule.template));
		}
	}
	if (!codes.size) {
		for (const field of Object.values(fields)) {
			collectCodes(codes, field, CODE_AFTER);
			collectCodes(codes, field, CODE_SENTENCE);
			collectCodes(codes, field, CODE_BEFORE);
		}
	}
	if (codes.size !== 1) return null;
	const lifetime = `${fields.subject}\n${fields.body}`.match(LIFETIME);
	const unit = lifetime?.[2] || lifetime?.[4] || '';
	const seconds = Number(lifetime?.[1] || lifetime?.[3] || 5) * (/^(?:秒|sec)/i.test(unit) ? 1 : 60);
	return { code: [...codes][0], ttl: Math.min(300, seconds) };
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
