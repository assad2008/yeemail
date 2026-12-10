import { parseHTML } from 'linkedom';

// 后台富文本（站点公告等）会渲染到**所有用户**的浏览器里，且与 Webmail 同源。
// 这里用白名单而不是黑名单：只保留排版标签，属性只允许链接的 http(s) href，
// 样式/事件/脚本/表单/iframe/meta 一律不进入结果。
// （signature-utils 里的 sanitize 是黑名单，挡不住 <svg/onload>、java&#9;script: 这类写法，
//  不能复用到公告这种跨用户渲染的位置。）
const ALLOWED_TAGS = new Set([
	'br', 'p', 'div', 'span', 'strong', 'b', 'em', 'i', 'u', 's', 'small', 'sub', 'sup',
	'ul', 'ol', 'li', 'a', 'h1', 'h2', 'h3', 'h4', 'blockquote', 'code', 'pre', 'hr'
]);

// 连内容一起丢弃的标签；其余不允许的标签只拆壳、保留文字。
const DROP_WITH_CONTENT = new Set(['script', 'style', 'noscript', 'template', 'iframe', 'object', 'embed', 'svg', 'math']);

// 只给 <a> 放 href，其它属性（style/class/id/on*/src/...）全部丢弃。
const ALLOWED_ATTRS = {
	a: ['href']
};

const SAFE_HREF = /^https?:\/\//i;

// ---------------------------------------------------------------------------
// 邮件正文（Telegram 预览页 / 站内预览）：允许表格、排版和图片，但不允许脚本、
// 表单、内嵌框架与任何可执行 URL。页面与 Webmail 同源，所以这里按白名单收口，
// 而不是像旧实现那样只删 <script> 和 on* 属性（java&#9;script:、mXSS 都能绕过）。
// ---------------------------------------------------------------------------
const EMAIL_ALLOWED_TAGS = new Set([
	'a', 'abbr', 'acronym', 'address', 'article', 'aside', 'b', 'bdi', 'bdo', 'big',
	'blockquote', 'br', 'caption', 'center', 'cite', 'code', 'col', 'colgroup', 'dd',
	'del', 'details', 'dfn', 'div', 'dl', 'dt', 'em', 'figcaption', 'figure', 'font',
	'footer', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hr', 'i', 'img', 'ins',
	'kbd', 'li', 'main', 'mark', 'nav', 'ol', 'p', 'picture', 'pre', 'q', 's', 'samp',
	'section', 'small', 'source', 'span', 'strike', 'strong', 'style', 'sub', 'summary',
	'sup', 'table', 'tbody', 'td', 'tfoot', 'th', 'thead', 'time', 'tr', 'tt', 'u', 'ul',
	'var', 'video', 'audio', 'wbr'
]);

const EMAIL_DROP_WITH_CONTENT = new Set([
	'script', 'noscript', 'template', 'iframe', 'frame', 'frameset', 'object', 'embed',
	'applet', 'svg', 'math', 'link', 'meta', 'base', 'title', 'head', 'plaintext', 'xmp',
	'input', 'textarea', 'select', 'option', 'button'
]);

// 非 URL 的展示属性：这些属性无法执行代码。
const EMAIL_ALLOWED_ATTRS = new Set([
	'style', 'class', 'id', 'title', 'dir', 'lang', 'align', 'valign', 'width', 'height',
	'border', 'cellpadding', 'cellspacing', 'colspan', 'rowspan', 'bgcolor', 'color',
	'face', 'size', 'nowrap', 'scope', 'headers', 'abbr', 'axis', 'start', 'reversed',
	'type', 'alt', 'target', 'rel', 'controls', 'preload', 'loop', 'muted', 'playsinline',
	'datetime'
]);

// URL 属性：值必须落在允许的协议里，否则整个属性丢掉。
const EMAIL_URL_ATTRS = new Set([
	'href', 'src', 'srcset', 'background', 'poster', 'data-src', 'data-original', 'data-lazy-src'
]);

const EMAIL_IMAGE_ATTRS = new Set(['src', 'srcset', 'background', 'poster', 'data-src', 'data-original', 'data-lazy-src']);

function isSafeUrl(value, { image = false } = {}) {
	const url = String(value ?? '').trim();

	if (!url) {
		return false;
	}

	// 浏览器解析协议前会剔除 ASCII 空白/控制字符，所以 java\tscript: 等同于 javascript:。
	// 判断协议时先去干净，避免制表符/换行绕过。
	const probe = url.replace(/[\u0000-\u0020\u007f-\u009f]/g, '');
	const scheme = probe.match(/^([a-z][a-z0-9+.-]*):/i);

	// 没有协议：相对路径、//host、/path、#anchor 都按站内地址处理。
	if (!scheme) {
		return true;
	}

	const name = scheme[1].toLowerCase();

	if (name === 'http' || name === 'https') {
		return true;
	}

	if (!image && name === 'mailto') {
		return true;
	}

	if (image && name === 'cid') {
		return true;
	}

	if (image && name === 'data') {
		return /^data:image\//i.test(probe);
	}

	return false;
}

// srcset 是「URL 描述符, URL 描述符」的列表，逐段校验后整段保留或丢弃。
function isSafeSrcset(value, image = true) {
	const parts = String(value ?? '').split(',').map(item => item.trim()).filter(Boolean);

	if (parts.length === 0) {
		return false;
	}

	return parts.every(part => isSafeUrl(part.split(/\s+/, 1)[0], { image }));
}

// 样式里不能出现可执行/可外链的写法。
function cleanCss(text) {
	return String(text ?? '')
		.replace(/expression\s*\(/gi, '')
		.replace(/javascript:/gi, '')
		.replace(/vbscript:/gi, '')
		.replace(/-moz-binding\s*:/gi, '')
		.replace(/behavior\s*:/gi, '')
		.replace(/@import[^;]*;?/gi, '');
}

function escapeText(value) {
	return String(value ?? '')
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;');
}

function tagOf(element) {
	return String(element?.localName || '').toLowerCase();
}

// 第一阶段：反复去掉不允许的标签，直到树里只剩白名单标签。
// 必须多轮：拆掉外层标签后，内层可能才暴露出来（例如 <form><img onerror=...></form>）。
function stripDisallowedTags(root, allowedTags, dropTags) {
	for (let pass = 0; pass < 50; pass++) {
		const bad = Array.from(root.querySelectorAll('*')).filter(el => !allowedTags.has(tagOf(el)));

		if (bad.length === 0) {
			return;
		}

		for (const element of bad) {
			if (!element.parentNode) {
				continue;
			}

			if (dropTags.has(tagOf(element))) {
				element.remove();
				continue;
			}

			// 其余标签只拆壳，保留文本内容。
			while (element.firstChild) {
				element.parentNode.insertBefore(element.firstChild, element);
			}
			element.remove();
		}
	}

	// 兜底：理论上到不了这里。真到了就整段清空，绝不返回未净化的内容。
	console.warn('rich text sanitize: tag stripping did not converge');
	root.replaceChildren();
}

// 第二阶段：属性只留白名单里的，链接只留 http(s)。
function stripDisallowedAttrs(root) {
	for (const element of Array.from(root.querySelectorAll('*'))) {
		const tag = tagOf(element);
		const allowedAttrs = ALLOWED_ATTRS[tag] || [];

		for (const name of element.getAttributeNames()) {
			if (!allowedAttrs.includes(name.toLowerCase())) {
				element.removeAttribute(name);
			}
		}

		if (tag === 'a') {
			const href = String(element.getAttribute('href') || '').trim();

			if (!SAFE_HREF.test(href) || href.length > 2000) {
				element.removeAttribute('href');
			}
		}
	}
}

// 新建一个空文档并把片段写进 body：直接 parseHTML(raw) 时单个元素会被 linkedom
// 当成根节点，body 是空的；写进 body 还能顺带吃掉 </body></html> 之类的越界闭合。
function parseFragment(raw) {
	const { document } = parseHTML('<!DOCTYPE html><html><head></head><body></body></html>');
	const root = document.body;

	if (!root) {
		return null;
	}

	root.innerHTML = raw;
	return { document, root };
}

// 整封邮件常常是 <html><head><style>…</style></head><body>…</body></html>。
// 片段解析会把 head 丢掉，导致营销邮件的样式条目失效，所以先把 head 里的 <style> 取出来。
function splitDocument(raw) {
	try {
		const { document } = parseHTML(raw);
		const headStyles = Array.from(document.head?.querySelectorAll('style') || [])
			.map(node => String(node.textContent || ''))
			.filter(Boolean);
		const bodyHtml = document.body && document.body.childNodes.length > 0
			? String(document.body.innerHTML || '')
			: '';

		return { headStyles, bodyHtml };
	} catch {
		return { headStyles: [], bodyHtml: '' };
	}
}

// 邮件正文净化：保留表格/排版/图片，去掉一切可执行内容。
export function sanitizeEmailDocument(value, options = {}) {
	const maxLength = Number.isFinite(options.maxLength) ? options.maxLength : 2000000;
	const raw = String(value ?? '');

	if (!raw) {
		return '';
	}

	try {
		const { headStyles, bodyHtml } = splitDocument(raw);
		const parsed = parseFragment(bodyHtml || raw);

		if (!parsed) {
			return '';
		}

		const { document, root } = parsed;

		// 头部样式补回正文开头，参与同一套净化流程。
		for (const css of headStyles) {
			const style = document.createElement('style');
			style.textContent = css;
			root.insertBefore(style, root.firstChild);
		}

		stripDisallowedTags(root, EMAIL_ALLOWED_TAGS, EMAIL_DROP_WITH_CONTENT);

		for (const element of Array.from(root.querySelectorAll('*'))) {
			const tag = tagOf(element);

			for (const name of element.getAttributeNames()) {
				const attr = name.toLowerCase();

				// 事件处理器、srcdoc、xmlns 等一律不在白名单内。
				if (!EMAIL_ALLOWED_ATTRS.has(attr) && !EMAIL_URL_ATTRS.has(attr) && !attr.startsWith('data-')) {
					element.removeAttribute(name);
					continue;
				}

				if (!EMAIL_URL_ATTRS.has(attr)) {
					continue;
				}

				const attrValue = element.getAttribute(name);
				const ok = attr === 'srcset'
					? isSafeSrcset(attrValue)
					: isSafeUrl(attrValue, { image: EMAIL_IMAGE_ATTRS.has(attr) });

				if (!ok) {
					element.removeAttribute(name);
				}
			}

			const style = element.getAttribute('style');
			if (style) {
				element.setAttribute('style', cleanCss(style));
			}

			if (tag === 'style') {
				element.textContent = cleanCss(element.textContent);
			}

			// 站外链接统一加 rel，避免反向窗口劫持。
			if (tag === 'a' && element.hasAttribute('href')) {
				element.setAttribute('rel', 'noopener noreferrer');
			}
		}

		return String(root.innerHTML ?? '').trim().slice(0, maxLength);
	} catch (e) {
		console.warn('email document sanitize failed:', e?.message);
		return escapeText(raw).slice(0, maxLength);
	}
}

// 允许少量排版标签的富文本净化；解析失败时退化为纯文本，绝不原样返回。
export function sanitizeRichText(value, options = {}) {
	const maxLength = Number.isFinite(options.maxLength) ? options.maxLength : 4000;
	const raw = String(value ?? '');

	if (!raw) {
		return '';
	}

	try {
		const parsed = parseFragment(raw);

		if (!parsed) {
			return '';
		}

		const { root } = parsed;

		stripDisallowedTags(root, ALLOWED_TAGS, DROP_WITH_CONTENT);
		stripDisallowedAttrs(root);

		return String(root.innerHTML ?? '').trim().slice(0, maxLength);
	} catch (e) {
		console.warn('rich text sanitize failed:', e?.message);
		return escapeText(raw).slice(0, maxLength);
	}
}

// 纯文本字段（标题、说明）：去掉所有标签并转义。
export function stripTags(value, options = {}) {
	const maxLength = Number.isFinite(options.maxLength) ? options.maxLength : 200;
	const raw = String(value ?? '');

	if (!raw) {
		return '';
	}

	return escapeText(
		raw.replace(/<[^>]*>/g, '').replace(/[\r\n]+/g, ' ')
	).trim().slice(0, maxLength);
}

export default { sanitizeRichText, sanitizeEmailDocument, stripTags };
