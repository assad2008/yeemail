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

// 主机安全校验：拒绝 IP 字面量、回环/内网/元数据地址与内部域名后缀。
// 返回小写主机名；不合法时抛错（错误码由调用方转成 i18n 文案）。
function assertSafeHost(host, invalidCode) {
	if (!host || BLOCKED_HOSTS.includes(host)) {
		throw new Error(invalidCode);
	}
	if (BLOCKED_SUFFIXES.some(suffix => host.endsWith(suffix))) {
		throw new Error(invalidCode);
	}
	if (host.startsWith('[') || host.includes(':')) {
		// IPv6 字面量一律拒绝：回环/ULA/链路本地难以穷举。
		throw new Error(invalidCode);
	}
	if (isBlockedIpv4(parseIpv4(host))) {
		throw new Error(invalidCode);
	}
	if (!host.includes('.')) {
		// 单标签主机（http://intranet/）在集群内会被解析到内网服务。
		throw new Error(invalidCode);
	}
	return host;
}

// 通用的出站地址校验（Webhook / S3 Endpoint 等后台可配、Worker 会主动请求的地址）。
// 只允许 https，拒绝 userinfo、内网/元数据/单标签主机；端口不限（S3 兼容存储常用非 443）。
// 返回 origin + pathname，查询串与 hash 一律丢弃。
export function assertSafeOutboundUrl(raw) {
	const value = normalizeBaseUrl(raw);
	if (!value) {
		throw new Error('outbound_url_empty');
	}
	if (value.length > 300 || /\s/.test(value)) {
		throw new Error('outbound_url_invalid');
	}

	let url;
	try {
		url = new URL(value);
	} catch {
		throw new Error('outbound_url_invalid');
	}

	if (url.protocol !== 'https:') {
		throw new Error('outbound_url_insecure');
	}
	if (url.username || url.password) {
		throw new Error('outbound_url_invalid');
	}

	assertSafeHost(url.hostname.toLowerCase(), 'outbound_url_invalid');

	return `${url.origin}${url.pathname}`.replace(/\/+$/, '');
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

	assertSafeHost(url.hostname.toLowerCase(), 'ai_base_url_invalid');

	return `${url.origin}${url.pathname}`.replace(/\/+$/, '');
}

export default { normalizeBaseUrl, assertSafeBaseUrl, assertSafeOutboundUrl };
