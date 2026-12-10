import verifyUtils from './verify-utils';
import BizError from '../error/biz-error';
import { t } from '../i18n/i18n';

// 收件人/抄送/密送统一走这里：既校验格式，也顺带去重。
// 之前只有 cc/bcc 走校验，receiveEmail 直接透传给 Resend / Cloudflare 的 to 字段。
export function normalizeAddressList(value) {
	if (value == null || value === '') {
		return [];
	}

	const list = Array.isArray(value) ? value : [value];
	const result = [];
	const seen = new Set();

	for (const item of list) {
		const address = String(item ?? '').trim();

		if (!address) {
			continue;
		}

		if (!verifyUtils.isEmail(address)) {
			throw new BizError(t('notEmail'));
		}

		const key = address.toLowerCase();
		if (seen.has(key)) {
			continue;
		}

		seen.add(key);
		result.push(address);
	}

	return result;
}

// 发件人显示名：去掉 CR/LF 与尖括号/引号，避免拼出额外的信头或第二个邮箱。
export function sanitizeSenderName(name, maxLength = 80) {
	return String(name ?? '')
		.replace(/[\r\n]+/g, ' ')
		.replace(/[<>"]/g, '')
		.trim()
		.slice(0, maxLength);
}

// 主题只走 JSON 字段，但仍然不允许换行，避免任何 MIME 拼接实现被注入信头。
export function sanitizeSubject(subject, maxLength = 500) {
	return String(subject ?? '').replace(/[\r\n]+/g, ' ').trim().slice(0, maxLength);
}

// `Name <addr>`；没有显示名时只发地址，避免出现 ` <addr>` 这种非法 From。
export function formatSender(name, address) {
	const safeName = sanitizeSenderName(name);
	return safeName ? `${safeName} <${address}>` : String(address ?? '');
}

export default { normalizeAddressList, sanitizeSenderName, sanitizeSubject, formatSender };
