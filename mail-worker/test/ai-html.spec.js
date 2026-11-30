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

const textsOf = nodes => nodes.map(node => node.text);

describe('正文 HTML 分块', () => {
	it('按块级元素切分，跳过只有图片的块', () => {
		const texts = textsOf(parseHtmlBlocks(EMAIL_HTML).nodes);

		expect(texts).toContain('Discover how GitHub’s latest innovations give developers more control over what ships');
		expect(texts).toContain('First paragraph text that should be translated as a whole.');
		expect(texts).toContain('Click');
		expect(texts).toContain('here');
		expect(texts).toContain('to register');
		expect(texts).toContain('Amount');
		// 只有图片的容器不产生文本片段
		expect(texts.some(text => text.includes('logo'))).toBe(false);
	});

	it('译文写回后保留图片、链接与样式', () => {
		const { document, nodes } = parseHtmlBlocks(EMAIL_HTML);
		applyHtmlBlocks(nodes, nodes.map(node => `译:${node.text}`));
		const html = serializeHtml(document);

		expect(html).toContain('译:Discover how GitHub');
		expect(html).toContain('<img src="https://cdn.example.com/logo.png"');
		expect(html).toContain('<style>.x { color: red; }</style>');
		// 链接本身必须留着，只翻译链接文字
		expect(html).toContain('<a href="https://example.com/register">译:here</a>');
	});

	it('空译文保持原文不动', () => {
		const { document, nodes } = parseHtmlBlocks('<div>Hello world</div><div>Second block</div>');
		applyHtmlBlocks(nodes, ['译文一', '']);

		const html = serializeHtml(document);
		expect(html).toContain('译文一');
		expect(html).toContain('Second block');
	});

	it('换行与内联样式不会被抹掉', () => {
		const { document, nodes } = parseHtmlBlocks(
			'<p style="color:red">第一行<br>第二行 <b>加粗</b> 结尾</p>'
		);
		expect(textsOf(nodes)).toEqual(['第一行', '第二行', '加粗', '结尾']);

		applyHtmlBlocks(nodes, ['line one', 'line two', 'bold', 'end']);
		const html = serializeHtml(document);

		expect(html).toContain('<p style="color:red">');
		expect(html).toContain('<br>');
		expect(html).toContain('<b>bold</b>');
		// 原文文本节点两侧的空格保留，英文单词不会粘在一起
		expect(html).toContain('line one<br>line two <b>bold</b> end');
	});

	it('文本节点两侧的空白保持原样，英文单词不会粘连', () => {
		const { document, nodes } = parseHtmlBlocks('<p>Hello <b>world</b>!</p>');
		applyHtmlBlocks(nodes, ['你好 ', '世界', '！']);

		expect(serializeHtml(document)).toContain('<p>你好 <b>世界</b>！</p>');
	});

	it('源文没有空格时，译成英文会自动补空格', () => {
		const { document, nodes } = parseHtmlBlocks('<p>请<a href="https://example.com">点击这里</a>完成验证</p>');
		applyHtmlBlocks(nodes, ['Please', 'click here', 'complete verification']);
		const html = serializeHtml(document);

		// 标签结构不变，渲染出来的英文单词之间有空格
		expect(html).toContain('<a href="https://example.com">click here </a>');
		expect(html.replace(/<[^>]+>/g, '')).toBe('Please click here complete verification');
	});

	it('图片旁边的文字也会翻译，不再整块跳过', () => {
		const { document, nodes } = parseHtmlBlocks(
			'<table><tr><td><img src="https://cdn.example.com/a.png"><span>邀请你参与评审</span></td></tr></table>'
		);
		expect(textsOf(nodes)).toContain('邀请你参与评审');

		applyHtmlBlocks(nodes, nodes.map(() => 'You are invited to review'));
		const html = serializeHtml(document);
		expect(html).toContain('<img src="https://cdn.example.com/a.png">');
		expect(html).toContain('You are invited to review');
	});

	it('转发头、签名、分隔线不参与翻译', () => {
		const texts = textsOf(parseHtmlBlocks(`<div>
			<div>---------- Forwarded message ----------</div>
			<div>发件人: someone@example.com</div>
			<div>Best regards,<br>Alice</div>
			<div>-----</div>
			<div>正文内容需要翻译</div>
		</div>`).nodes);

		expect(texts).toContain('正文内容需要翻译');
		expect(texts.some(text => /Forwarded message/i.test(text))).toBe(false);
		expect(texts.some(text => text.includes('someone@example.com'))).toBe(false);
		expect(texts.some(text => /Best regards/i.test(text))).toBe(false);
		expect(texts.some(text => /^[-_=*·•\s]+$/.test(text))).toBe(false);
	});

	it('不翻译 style/script 里的内容', () => {
		const texts = textsOf(parseHtmlBlocks(
			'<style>.a { color: red; }</style><script>var a = 1;</script><p>正文</p>'
		).nodes);

		expect(texts).toEqual(['正文']);
	});
});

describe('整封 HTML 文档的正文分块', () => {
	// 线上邮件几乎都是完整文档；旧逻辑把 <body> 里的 <html> 当成一个含媒体的块整体跳过，
	// 导致「翻译正文」永远提示没有可翻译的正文。
	const FULL_DOC = `<!DOCTYPE html>
<html lang="zh-cn">
<head>
  <meta charset="utf-8">
  <title>通知</title>
  <style type="text/css">a { color: #1366ec; }</style>
</head>
<body>
  <div class="mail">
    <div class="header"><a href="https://example.com"><img src="https://cdn.example.com/logo.png" alt="logo"></a></div>
    <div class="body"><p>尊敬的用户：您的证书还有 5 天过期。</p></div>
    <div class="footer"><a href="https://example.com/help">查看详情</a></div>
  </div>
</body>
</html>`;

	it('文档外壳不参与分块，正文片段能被切出来', () => {
		const texts = textsOf(parseHtmlBlocks(FULL_DOC).nodes);

		expect(texts.length).toBeGreaterThan(0);
		expect(texts).toContain('尊敬的用户：您的证书还有 5 天过期。');
		expect(texts).toContain('查看详情');
		// 只有 logo 的头部不产生文本片段
		expect(texts.some(text => text.includes('logo'))).toBe(false);
	});

	it('译文写回后保留 head 样式、图片与页脚链接', () => {
		const { document, nodes } = parseHtmlBlocks(FULL_DOC);
		applyHtmlBlocks(nodes, nodes.map(node => `译:${node.text}`));
		const html = serializeHtml(document);

		expect(html).toContain('译:尊敬的用户：您的证书还有 5 天过期。');
		expect(html).toContain('<style type="text/css">a { color: #1366ec; }</style>');
		expect(html).toContain('<img src="https://cdn.example.com/logo.png"');
		expect(html).toContain('<a href="https://example.com/help">译:查看详情</a>');
	});

	it('没有任何标签的纯文本正文也能翻译', () => {
		const { document, nodes } = parseHtmlBlocks('这是一封纯文本邮件');
		expect(nodes).toHaveLength(1);

		applyHtmlBlocks(nodes, ['This is a plain text mail']);
		expect(serializeHtml(document)).toContain('This is a plain text mail');
	});

	it('纯文本包在文档外壳里也能翻译', () => {
		const { document, nodes } = parseHtmlBlocks('<html><body>裸文本正文</body></html>');
		expect(textsOf(nodes)).toEqual(['裸文本正文']);

		applyHtmlBlocks(nodes, ['bare text body']);
		expect(serializeHtml(document)).toContain('bare text body');
	});
});

describe('纯文本转正文 HTML', () => {
	it('按行包段落并转义', () => {
		const html = textToHtml('第一行 <b>x</b>\n\n第二行 & 号');
		expect(html).toBe('<p>第一行 &lt;b&gt;x&lt;/b&gt;</p><p>第二行 &amp; 号</p>');
	});
});
