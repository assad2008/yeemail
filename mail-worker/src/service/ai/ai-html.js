import { parseHTML } from 'linkedom';

// 块级容器：只要节点里有块级子元素，就继续往下钻，避免把整段外层容器当成一个段落。
const BLOCK_TAGS = new Set([
	'div', 'p', 'li', 'td', 'th', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
	'blockquote', 'pre', 'dd', 'dt', 'figcaption', 'section', 'article',
	'header', 'footer', 'main', 'aside', 'table', 'tbody', 'thead', 'tr',
	'ul', 'ol', 'center'
]);

const SKIP_TAGS = new Set(['script', 'style', 'head', 'title', 'noscript', 'template']);

// 含媒体的块不翻：直接替换 textContent 会把图片/视频弄丢。
const MEDIA_SELECTOR = 'img,svg,picture,video,audio,iframe,object,embed';

// 这些块不属于正文：转发标记、转发头字段、转发者签名、联系方式行、纯符号分隔线。
const FORWARD_MARKER = /-{2,}\s*(?:forwarded message|original message|转发的邮件|转发邮件|原始邮件)\s*-{2,}|^begin forwarded message:?$/im;
const MAIL_HEADER_LINE = /^[ \t]*(?:发件人|发件日期|发送时间|发送日期|收件人|抄送|密送|主题|日期|from|sent|date|to|cc|bcc|subject|reply-to)[ \t]*[:：]/im;
const SIGNATURE_HINT = /(best\s+regards|kind\s+regards|sent\s+from\s+my|发自我的|此致|敬礼)/i;
const SEPARATOR_LINE = /^[-=_*·•\s]+$/;
const CONTACT_HINT = /^(?:my\s+)?(?:homepage|twitter|x\.com|github|website|blog|linkedin|wechat|weibo|telegram|phone|tel\b|mobile|email|e-mail|地址|电话|手机|网址|主页|博客|微博|微信)/i;

function isNoiseBlock(raw) {
	if (!raw) {
		return true;
	}
	if (SEPARATOR_LINE.test(raw)) {
		return true;
	}
	if (FORWARD_MARKER.test(raw) || MAIL_HEADER_LINE.test(raw) || SIGNATURE_HINT.test(raw)) {
		return true;
	}

	// 「My HomePage: https://…」这类纯联系方式行；带链接的正常句子仍然要翻。
	const text = normalizeText(raw);
	if (/https?:\/\//i.test(text)) {
		const withoutLinks = text.replace(/https?:\/\/\S+/gi, '').replace(/[\s:：\-—|]+/g, ' ').trim();
		if (CONTACT_HINT.test(withoutLinks) || withoutLinks.length < 12) {
			return true;
		}
	}

	return false;
}

function normalizeText(value) {
	return String(value || '')
		.replace(/[\u200B-\u200F\uFEFF\u00AD\u034F\u00A0\u3000]/g, '')
		.replace(/\s+/g, ' ')
		.trim();
}

function walk(parent, out) {
	for (const el of parent.children) {
		const tag = String(el.tagName || '').toLowerCase();
		if (SKIP_TAGS.has(tag)) {
			continue;
		}

		const hasBlockChild = [...el.children].some(child => BLOCK_TAGS.has(String(child.tagName || '').toLowerCase()));
		if (hasBlockChild) {
			walk(el, out);
			continue;
		}

		if (el.querySelector(MEDIA_SELECTOR)) {
			continue;
		}

		const raw = el.textContent || '';
		if (isNoiseBlock(raw)) {
			continue;
		}

		const text = normalizeText(raw);
		if (!text) {
			continue;
		}

		out.push({ el, text });
	}
}

// 把正文 HTML 拆成有序文本块；返回 document 与节点引用，翻译后再写回同一份 DOM。
export function parseHtmlBlocks(html) {
	const source = String(html || '').trim();
	const { document } = parseHTML(`<!DOCTYPE html><html><body>${source}</body></html>`);
	const nodes = [];
	walk(document.body, nodes);
	return { document, nodes };
}

// 按顺序把译文写回对应块；空译文保持原文。
export function applyHtmlBlocks(nodes, translations = []) {
	nodes.forEach((node, index) => {
		const value = String(translations[index] || '').trim();
		if (!value) {
			return;
		}
		node.el.textContent = value;
	});
}

export function serializeHtml(document) {
	return document?.body?.innerHTML || '';
}

// 纯文本邮件没有 HTML，包成段落再翻译。
export function textToHtml(text) {
	return String(text || '')
		.split('\n')
		.map(line => line.trim())
		.filter(Boolean)
		.map(line => `<p>${line.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>`)
		.join('');
}

export default {
	parseHtmlBlocks,
	applyHtmlBlocks,
	serializeHtml,
	textToHtml
};
