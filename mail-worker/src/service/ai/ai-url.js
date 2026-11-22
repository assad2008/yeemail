// 后台可配的 OpenAI 兼容地址：只允许 https，拒绝本地/内网/元数据地址。
// 注意：字符串校验挡不住 DNS rebinding，真正的边界是「仅管理员可改」+ 出站 443。

const BLOCKED_SUFFIXES = ['.local', '.internal', '.localhost', '.lan', '.home.arpa', '.corp'];
const BLOCKED_HOSTS = ['localhost', 'metadata', 'metadata.google.internal', 'instance-data'];

function parseIpv4(host) {
	const parts = host.split('.');
	if (parts.length !== 4) {
		return null;
	}
	const nums = parts.map(item => Number(item));
	if (nums.some(item => !Number.isInteger(item) || item < 0 || item > 255)) {
		return null;
	}
	return nums;
}

function isBlockedIpv4(nums) {
	if (!nums) {
		return false;
	}
	const [a, b] = nums;
	if (a === 0 || a === 10 || a === 127 || a === 224 || a === 255) return true;
	if (a === 169 && b === 254) return true;
	if (a === 172 && b >= 16 && b <= 31) return true;
	if (a === 192 && b === 168) return true;
	if (a === 192 && b === 0) return true;
	if (a === 100 && b >= 64 && b <= 127) return true;
	if (a === 198 && (b === 18 || b === 19)) return true;
	if (a === 198 && b === 51) return true;
	if (a === 203 && b === 0) return true;
	return false;
}

export function normalizeBaseUrl(raw) {
	return String(raw || '').trim().replace(/\/+$/, '');
}

// 通过则返回规范化地址，否则抛错（错误码由调用方转成 i18n 文案）。
export function assertSafeBaseUrl(raw) {
	const value = normalizeBaseUrl(raw);
	if (!value) {
		throw new Error('ai_base_url_empty');
	}
	if (value.length > 300 || /\s/.test(value)) {
		throw new Error('ai_base_url_invalid');
	}

	let url;
	try {
		url = new URL(value);
	} catch {
		throw new Error('ai_base_url_invalid');
	}

	if (url.protocol !== 'https:') {
		throw new Error('ai_base_url_insecure');
	}
	if (url.username || url.password) {
		throw new Error('ai_base_url_invalid');
	}
	if (url.port && url.port !== '443') {
		throw new Error('ai_base_url_invalid');
	}

	const host = url.hostname.toLowerCase();
	if (!host || BLOCKED_HOSTS.includes(host)) {
		throw new Error('ai_base_url_invalid');
	}
	if (BLOCKED_SUFFIXES.some(suffix => host.endsWith(suffix))) {
		throw new Error('ai_base_url_invalid');
	}
	if (host.startsWith('[') || host.includes(':')) {
		// IPv6 字面量一律拒绝：回环/ULA/链路本地难以穷举。
		throw new Error('ai_base_url_invalid');
	}
	if (isBlockedIpv4(parseIpv4(host))) {
		throw new Error('ai_base_url_invalid');
	}

	return `${url.origin}${url.pathname}`.replace(/\/+$/, '');
}

export default { normalizeBaseUrl, assertSafeBaseUrl };
