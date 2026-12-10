// /oss、/attachments、/static 是匿名可读的公共对象前缀。
// KV 存储模式下对象与 auth-uid: / setting: / public_key: 等业务键共用同一个命名空间，
// 所以「请求路径 → 对象键」必须过白名单，否则等于把登录态和后台密钥当公开文件发出去。
export const PUBLIC_OBJECT_PREFIXES = ['attachments/', 'static/'];

export function isPublicObjectKey(key) {
	if (typeof key !== 'string') {
		return false;
	}

	const value = key.trim();

	if (!value || value.length > 300) {
		return false;
	}

	// 冒号是 KV 业务键的分隔符；.. / 反斜杠 / NUL / 换行用于路径穿越与头部注入。
	if (value.includes(':') || value.includes('..') || value.includes('\\') || value.includes('\0')
		|| /[\r\n]/.test(value)) {
		return false;
	}

	return PUBLIC_OBJECT_PREFIXES.some(prefix => value.startsWith(prefix) && value.length > prefix.length);
}

export default { PUBLIC_OBJECT_PREFIXES, isPublicObjectKey };
