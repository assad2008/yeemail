const MAX_SIGNATURE_LENGTH = 3000;

// 签名是用户自己的 HTML，只做最小化清理：去掉脚本/内嵌框架和事件属性，限制长度。
function sanitize(value) {
	let html = String(value ?? '');
	if (!html) {
		return '';
	}

	html = html
		.replace(/<\s*script[^>]*>[\s\S]*?<\s*\/\s*script\s*>/gi, '')
		.replace(/<\s*(script|iframe|object|embed|link|meta)[^>]*>/gi, '')
		.replace(/\son\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
		.replace(/javascript:/gi, '');

	return html.slice(0, MAX_SIGNATURE_LENGTH);
}

export default { sanitize, MAX_SIGNATURE_LENGTH };
