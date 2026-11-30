import { parseHTML } from 'linkedom';

// 块级容器：用来判断一个元素内部是否还套着更细的正文块。
const BLOCK_TAGS = new Set([
	'div', 'p', 'li', 'td', 'th', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
	'blockquote', 'pre', 'dd', 'dt', 'figcaption', 'section', 'article',
	'header', 'footer', 'main', 'aside', 'table', 'tbody', 'thead', 'tr',
	'ul', 'ol', 'center'
]);

const SKIP_TAGS = new Set(['script', 'style', 'head', 'title', 'noscript', 'template']);

// 文档外壳：真实邮件绝大多数存的是整封 HTML（<!DOCTYPE html><html><body>…）。
// 这些标签不是块级元素，必须无条件下钻，否则整封信会被当成一个块整体跳过。
const CONTAINER_TAGS = new Set(['html', 'body']);

const TEXT_NODE = 3;
const ELEMENT_NODE = 1;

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

function tagName(node) {
	return String(node?.tagName || '').toLowerCase();
}

// 只收集"文本节点"，翻译写回时只改 nodeValue：
// 链接、加粗、颜色、<br> 换行、图片都是元素节点，原样保留，不会被 textContent 抹掉。
// state.line 记录片段所在的"行"：<br> 或新的块级元素都会换行，换行两侧不补空格。
function walk(parent, out, state) {
	for (const node of parent.childNodes) {
		if (node.nodeType === TEXT_NODE) {
			const text = normalizeText(node.nodeValue);
			if (text) {
				out.push({ node, text, line: state.line });
			}
			continue;
		}

		if (node.nodeType !== ELEMENT_NODE) {
			continue;
		}

		const tag = tagName(node);
		if (SKIP_TAGS.has(tag)) {
			continue;
		}
		if (tag === 'br') {
			state.line++;
			continue;
		}

		if (CONTAINER_TAGS.has(tag)) {
			walk(node, out, state);
			continue;
		}

		// 这一层本身就是一块（内部没有更细的块）时，整块是转发头/签名/分隔线就整块跳过。
		const hasBlockChild = [...node.children].some(child => BLOCK_TAGS.has(tagName(child)));
		if (!hasBlockChild && isNoiseBlock(node.textContent || '')) {
			continue;
		}

		walk(node, out, state);
		if (BLOCK_TAGS.has(tag)) {
			state.line++;
		}
	}
}

// 把正文 HTML 拆成有序文本片段；返回 document 与文本节点引用，翻译后写回同一份 DOM。
export function parseHtmlBlocks(html) {
	const source = String(html || '').trim();
	const { document } = parseHTML(`<!DOCTYPE html><html><body>${source}</body></html>`);
	const nodes = [];
	walk(document.body, nodes, { line: 0 });
	return { document, nodes };
}

// 按顺序把译文写回对应文本节点；空译文保持原文。
export function applyHtmlBlocks(nodes, translations = []) {
	nodes.forEach((node, index) => {
		const value = String(translations[index] || '').trim();
		if (!value) {
			return;
		}

		// 保留原文两侧空白，避免跨元素拼接时英文单词粘在一起。
		const raw = String(node.node.nodeValue || '');
		const lead = /^\s*/.exec(raw)?.[0] || '';
		const trail = /\s*$/.exec(raw)?.[0] || '';
		node.node.nodeValue = `${lead}${value}${trail}`;
	});

	// 原文没有空格（如中文）时，译成英文后相邻片段会粘在一起，同行内按需补一个空格。
	for (let index = 1; index < nodes.length; index++) {
		const previous = nodes[index - 1];
		const current = nodes[index];
		if (previous.line !== current.line) {
			continue;
		}
		const left = String(previous.node.nodeValue || '');
		const right = String(current.node.nodeValue || '');
		if (/[A-Za-z0-9]$/.test(left) && /^[A-Za-z0-9]/.test(right)) {
			previous.node.nodeValue = `${left} `;
		}
	}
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
