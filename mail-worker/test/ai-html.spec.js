import { describe, it, expect } from 'vitest';
import { parseHtmlBlocks, applyHtmlBlocks, serializeHtml, textToHtml } from '../src/service/ai/ai-html.js';

const EMAIL_HTML = `<div dir="ltr">
  <div><img src="https://cdn.example.com/logo.png" alt="logo"></div>
  <div>Discover how GitHub’s latest innovations give developers more control over what ships</div>
  <div><p>First paragraph text that should be translated as a whole.</p></div>
  <p>Click <a href="https://example.com/register">here</a> to register</p>
  <table><tr><td>Amount</td><td>1288</td></tr></table>
  <style>.x { color: red; }</style>
</div>`;

describe('正文 HTML 分块', () => {
	it('按块级元素切分，跳过只有图片的块', () => {
		const { nodes } = parseHtmlBlocks(EMAIL_HTML);
		const texts = nodes.map(node => node.text);

		expect(texts).toContain('Discover how GitHub’s latest innovations give developers more control over what ships');
		expect(texts).toContain('First paragraph text that should be translated as a whole.');
		expect(texts).toContain('Click here to register');
		expect(texts).toContain('Amount');
		// 只有图片的容器不产生文本块
		expect(texts.some(text => text.includes('logo'))).toBe(false);
	});

	it('译文写回后保留图片与样式', () => {
		const { document, nodes } = parseHtmlBlocks(EMAIL_HTML);
		const translations = nodes.map(node => `译:${node.text}`);

		applyHtmlBlocks(nodes, translations);
		const html = serializeHtml(document);

		expect(html).toContain('译:Discover how GitHub');
		expect(html).toContain('<img src="https://cdn.example.com/logo.png"');
		expect(html).toContain('<style>.x { color: red; }</style>');
		expect(html).not.toContain('Click <a href');
	});

	it('空译文保持原文不动', () => {
		const { document, nodes } = parseHtmlBlocks('<div>Hello world</div><div>Second block</div>');
		applyHtmlBlocks(nodes, ['译文一', '']);

		const html = serializeHtml(document);
		expect(html).toContain('译文一');
		expect(html).toContain('Second block');
	});
});

describe('纯文本转正文 HTML', () => {
	it('按行包段落并转义', () => {
		const html = textToHtml('第一行 <b>x</b>\n\n第二行 & 号');
		expect(html).toBe('<p>第一行 &lt;b&gt;x&lt;/b&gt;</p><p>第二行 &amp; 号</p>');
	});
});
