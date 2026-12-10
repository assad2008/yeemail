import { describe, it, expect } from 'vitest';
import { sanitizeEmailDocument } from '../src/utils/html-sanitizer.js';
import emailHtmlTemplate from '../src/template/email-html.js';
import {
	normalizeAddressList,
	sanitizeSenderName,
	sanitizeSubject,
	formatSender
} from '../src/utils/address-utils.js';
import jwtUtils from '../src/utils/jwt-utils.js';
import resendService from '../src/service/resend-service.js';

function decodePayload(token) {
	const part = token.split('.')[1];
	const padded = part.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (part.length % 4)) % 4);
	return JSON.parse(atob(padded));
}

describe('邮件正文白名单净化（Telegram 预览页）', () => {
	it('保留表格、内联样式、链接与 <style>，保证邮件排版可用', () => {
		const html = sanitizeEmailDocument(
			'<table width="600"><tr><td style="color:#333;padding:8px" align="center">' +
			'<a href="https://example.com/x">链接</a></td></tr></table><style>.m{color:red}</style>'
		);

		expect(html).toContain('<table width="600">');
		expect(html).toContain('style="color:#333;padding:8px"');
		expect(html).toContain('href="https://example.com/x"');
		expect(html).toContain('<style>.m{color:red}</style>');
	});

	it('删除脚本、事件属性、内嵌框架与表单控件', () => {
		const html = sanitizeEmailDocument(
			'<p onclick="alert(1)">hi</p><script>alert(1)</script>' +
			'<iframe src="https://evil"></iframe><img src="https://cdn/x.png" onerror="alert(1)">' +
			'<form action="https://evil"><input name="p"><button>go</button><p>keep</p></form>'
		);

		expect(html).not.toMatch(/alert|onerror|onclick|iframe|<input|<button|action=/i);
		expect(html).toContain('<p>hi</p>');
		expect(html).toContain('<img src="https://cdn/x.png">');
		expect(html).toContain('<p>keep</p>');
	});

	it('java&#9;script: 与 javascript: 链接都被丢弃', () => {
		expect(sanitizeEmailDocument('<a href="javascript:alert(1)">x</a>')).not.toContain('javascript');
		// 浏览器会先剔除 URL 里的制表符，所以实体化后的写法等价于 javascript:
		expect(sanitizeEmailDocument('<a href="java&#9;script:alert(1)">x</a>')).not.toContain('href');
		expect(sanitizeEmailDocument('<a href="mailto:a@b.com">x</a>')).toContain('mailto:a@b.com');
		expect(sanitizeEmailDocument('<a href="https://a.com">x</a>')).toContain('rel="noopener noreferrer"');
	});

	it('srcset 里混入伪协议时整段丢弃', () => {
		const ok = sanitizeEmailDocument('<img srcset="https://cdn/a.png 1x, https://cdn/a2.png 2x">');
		expect(ok).toContain('srcset=');

		const bad = sanitizeEmailDocument('<img srcset="https://cdn/a.png 1x, javascript:alert(1) 2x">');
		expect(bad).not.toContain('srcset');
	});

	it('样式里的可执行写法与 @import 被清掉', () => {
		const attr = sanitizeEmailDocument('<p style="background:url(javascript:alert(1));width:10px">x</p>');
		expect(attr).not.toContain('javascript');
		expect(attr).toContain('width:10px');

		const styleTag = sanitizeEmailDocument('<style>@import url(https://evil/x.css); .a{color:red}</style>');
		expect(styleTag).not.toContain('@import');
		expect(styleTag).toContain('.a{color:red}');
	});

	it('整封 HTML 的 <head><style> 不会丢（营销邮件依赖它排版）', () => {
		const html = sanitizeEmailDocument(
			'<!DOCTYPE html><html><head><style>.w{width:600px}@import url(https://evil/x.css);</style></head>' +
			'<body bgcolor="#ffffff"><table class="w"><tr><td>正文</td></tr></table></body></html>'
		);

		expect(html).toContain('.w{width:600px}');
		expect(html).not.toContain('@import');
		expect(html).toContain('<table class="w">');
		expect(html).not.toContain('<html');
	});

	it('相对路径与 data:image 图片保留，file:/data:text 被拒绝', () => {
		expect(sanitizeEmailDocument('<img src="images/a.png">')).toContain('src="images/a.png"');
		expect(sanitizeEmailDocument('<img src="/attachments/a.png">')).toContain('src="/attachments/a.png"');
		expect(sanitizeEmailDocument('<img src="data:image/png;base64,AAAA">')).toContain('data:image/png');
		expect(sanitizeEmailDocument('<img src="file:///etc/passwd">')).not.toContain('file:');
		expect(sanitizeEmailDocument('<a href="data:text/html,<script>alert(1)</script>">x</a>')).not.toContain('data:');
	});

	it('SVG/未知标签被拆壳或删除，文本不丢', () => {
		expect(sanitizeEmailDocument('<svg><script>alert(1)</script></svg><p>x</p>')).toBe('<p>x</p>');
		expect(sanitizeEmailDocument('<marquee>文字</marquee>')).toBe('文字');
	});
});

describe('预览页模板输出', () => {
	const page = emailHtmlTemplate(
		'<p onclick="alert(1)">正文</p><script>alert(1)</script><img src=x onerror=alert(1)>',
		'nonce123'
	);

	it('不把可执行内容带进页面', () => {
		expect(page).not.toMatch(/onerror|onclick|alert\(1\)/);
		expect(page).not.toMatch(/\\u003Cscript/i);
	});

	it('站内邮件的内嵌图 {{domain}} 前缀仍然可用', () => {
		// 站内发出的邮件用 {{domain}}attachments/... 引用内嵌图，预览页要还原成根路径后保留。
		const page = emailHtmlTemplate('<img src="{{domain}}attachments/ab12.png" width="100">', 'n');
		expect(page).toContain('/attachments/ab12.png');
		expect(page).not.toContain('{{domain}}');
	});

	it('保留 nonce 与正文', () => {
		expect(page).toContain('nonce="nonce123"');
		expect(page).toContain('正文');
	});
});

describe('收件人校验', () => {
	it('过滤空值、去重并保留顺序', () => {
		expect(normalizeAddressList(['a@b.com', ' ', 'A@B.com', 'c@d.com'])).toEqual(['a@b.com', 'c@d.com']);
		expect(normalizeAddressList('a@b.com')).toEqual(['a@b.com']);
		expect(normalizeAddressList(null)).toEqual([]);
	});

	it('拒绝非法地址与带信头注入的地址', () => {
		expect(() => normalizeAddressList(['a@b.com\r\nBcc: x@y.com'])).toThrow();
		expect(() => normalizeAddressList(['not-an-email'])).toThrow();
		expect(() => normalizeAddressList(['a@b.com', 'bad@'])).toThrow();
	});
});

describe('发件人显示名与主题清洗', () => {
	it('去掉 CRLF 与尖括号/引号', () => {
		expect(sanitizeSenderName('张三\r\nBcc: x@y.com')).toBe('张三 Bcc: x@y.com');
		expect(sanitizeSenderName('Billing <billing@corp.com>, x')).toBe('Billing billing@corp.com, x');
		expect(formatSender('', 'a@b.com')).toBe('a@b.com');
		expect(formatSender('张三', 'a@b.com')).toBe('张三 <a@b.com>');
	});

	it('主题不允许换行', () => {
		expect(sanitizeSubject('标题\r\nBcc: x@y.com')).toBe('标题 Bcc: x@y.com');
	});
});

describe('会话绝对过期', () => {
	const context = { env: { jwt_secret: 'unit-test-secret' } };

	it('签发的登录 token 带 exp', async () => {
		const token = await jwtUtils.generateToken(context, { userId: 1, token: 'u', gen: 1 }, 30 * 24 * 3600);
		const payload = decodePayload(token);

		expect(typeof payload.exp).toBe('number');
		expect(payload.exp - payload.iat).toBe(30 * 24 * 3600);
	});

	it('过期 token 校验失败', async () => {
		const expired = await jwtUtils.generateToken(context, { userId: 1, token: 'u', gen: 1 }, -10);
		expect(await jwtUtils.verifyToken(context, expired)).toBeNull();
	});

	it('未过期 token 正常通过', async () => {
		const token = await jwtUtils.generateToken(context, { userId: 7, token: 'u', gen: 1 }, 600);
		expect((await jwtUtils.verifyToken(context, token))?.userId).toBe(7);
	});
});

describe('Resend Webhook 强制验签', () => {
	const body = '{"type":"email.delivered","data":{"email_id":"x"}}';

	it('未配置密钥时拒绝（fail-closed）', async () => {
		const context = { env: {}, req: { header: () => undefined } };
		expect(await resendService.verifySignature(context, body)).toBe(false);
	});

	it('缺少签名头时拒绝', async () => {
		const context = { env: { resend_webhook_secret: 'whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw' }, req: { header: () => undefined } };
		expect(await resendService.verifySignature(context, body)).toBe(false);
	});

	it('签名正确时通过，签名错误或时间戳过期时拒绝', async () => {
		const secret = 'whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw';
		const id = 'msg_1';
		const ts = String(Math.floor(Date.now() / 1000));
		const bytes = Uint8Array.from(atob(secret.replace(/^whsec_/, '')), ch => ch.charCodeAt(0));
		const key = await crypto.subtle.importKey('raw', bytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
		const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${id}.${ts}.${body}`));
		const sig = btoa(String.fromCharCode(...new Uint8Array(signature)));

		const headers = { 'svix-id': id, 'svix-timestamp': ts, 'svix-signature': `v1,${sig}` };
		const context = {
			env: { resend_webhook_secret: secret },
			req: { header: name => headers[name] }
		};

		expect(await resendService.verifySignature(context, body)).toBe(true);
		expect(await resendService.verifySignature(context, body + ' ')).toBe(false);

		const stale = {
			env: { resend_webhook_secret: secret },
			req: { header: name => (name === 'svix-timestamp' ? '1000000000' : headers[name]) }
		};
		expect(await resendService.verifySignature(stale, body)).toBe(false);
	});
});
