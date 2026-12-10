import { describe, it, expect } from 'vitest';
import { sanitizeRichText, stripTags } from '../src/utils/html-sanitizer.js';
import { isPublicObjectKey } from '../src/utils/object-key-utils.js';
import { assertSafeOutboundUrl, assertSafeBaseUrl } from '../src/service/ai/ai-url.js';
import { isAdminEmail } from '../src/utils/admin-utils.js';
import { timingSafeEqual } from '../src/utils/crypto-utils.js';

describe('富文本净化（站点公告等跨用户渲染位置）', () => {
	it('保留排版标签和文本', () => {
		const html = sanitizeRichText('<b>标题</b><br><p>正文</p>');
		expect(html).toContain('<b>标题</b>');
		expect(html).toContain('<br>');
		expect(html).toContain('<p>正文</p>');
	});

	it('删除脚本与内联事件', () => {
		expect(sanitizeRichText('<b>x</b><script>alert(1)</script>')).not.toContain('alert');
		expect(sanitizeRichText('<p onclick="alert(1)">x</p>')).not.toContain('onclick');
		expect(sanitizeRichText('<img src=x onerror="alert(1)">')).not.toContain('onerror');
	});

	it('不保留 img/style/iframe 等白名单外标签', () => {
		const html = sanitizeRichText('<div><form><img src=x onerror=alert(1)></form></div>');
		expect(html).toBe('<div></div>');
		expect(sanitizeRichText('<style>body{display:none}</style><p>x</p>')).toBe('<p>x</p>');
		expect(sanitizeRichText('<iframe src="//evil"></iframe><p>x</p>')).toBe('<p>x</p>');
	});

	it('链接只保留 http(s)，丢掉 javascript: 与制表符混淆写法', () => {
		expect(sanitizeRichText('<a href="https://example.com">x</a>')).toContain('href="https://example.com"');
		expect(sanitizeRichText('<a href="javascript:alert(1)">x</a>')).not.toContain('javascript');
		// 浏览器会忽略 URL 中的制表符/换行后再解析协议，这里必须按净化后的值判断。
		expect(sanitizeRichText('<a href="java&#9;script:alert(1)">x</a>')).not.toContain('javascript');
		expect(sanitizeRichText('<a href="https://a.com" onclick="x" style="color:red">x</a>'))
			.toBe('<a href="https://a.com">x</a>');
	});

	it('嵌套的非法标签能拆干净', () => {
		const html = sanitizeRichText('<div><form><table><tr><td><svg><a xlink:href="javascript:1">x</a></svg></td></tr></table></form></div>');
		expect(html).not.toContain('<svg');
		expect(html).not.toContain('<form');
		expect(html).not.toContain('javascript');
	});

	it('纯文本字段去掉标签并转义', () => {
		expect(stripTags('<b>公告</b> & 说明')).toBe('公告 &amp; 说明');
		expect(stripTags('a\r\nb')).toBe('a b');
		expect(stripTags('', { maxLength: 10 })).toBe('');
		expect(stripTags('x'.repeat(50), { maxLength: 5 })).toHaveLength(5);
	});
});

describe('公共对象键白名单（/oss、/attachments、/static）', () => {
	it('放行附件与站点静态资源', () => {
		expect(isPublicObjectKey('attachments/abc123.png')).toBe(true);
		expect(isPublicObjectKey('static/background/abc.png')).toBe(true);
		expect(isPublicObjectKey('static/logo/abc.svg')).toBe(true);
	});

	it('拒绝 KV 业务键与原始邮件', () => {
		expect(isPublicObjectKey('setting:')).toBe(false);
		expect(isPublicObjectKey('auth-uid:1')).toBe(false);
		expect(isPublicObjectKey('public_key:')).toBe(false);
		expect(isPublicObjectKey('send_day_count:2026-01-01')).toBe(false);
		expect(isPublicObjectKey('raw/1.eml')).toBe(false);
	});

	it('拒绝穿越与畸形键', () => {
		expect(isPublicObjectKey('attachments/../raw/1.eml')).toBe(false);
		expect(isPublicObjectKey('attachments\\raw\\1.eml')).toBe(false);
		expect(isPublicObjectKey('attachments/a\0b.png')).toBe(false);
		expect(isPublicObjectKey('attachments/a\r\nb.png')).toBe(false);
		expect(isPublicObjectKey('attachments/')).toBe(false);
		expect(isPublicObjectKey('')).toBe(false);
		expect(isPublicObjectKey(null)).toBe(false);
		expect(isPublicObjectKey('attachments/' + 'a'.repeat(400))).toBe(false);
	});
});

describe('后台可配出站地址校验', () => {
	it('允许 https 公网地址', () => {
		expect(assertSafeOutboundUrl('https://hooks.example.com/abc')).toBe('https://hooks.example.com/abc');
		expect(assertSafeOutboundUrl('https://minio.example.com:9000/bucket/')).toBe('https://minio.example.com:9000/bucket');
	});

	it('拒绝明文 http', () => {
		expect(() => assertSafeOutboundUrl('http://example.com/hook')).toThrow('outbound_url_insecure');
	});

	it('拒绝内网、回环、元数据与单标签主机', () => {
		expect(() => assertSafeOutboundUrl('https://127.0.0.1/x')).toThrow('outbound_url_invalid');
		expect(() => assertSafeOutboundUrl('https://169.254.169.254/latest/meta-data/')).toThrow('outbound_url_invalid');
		expect(() => assertSafeOutboundUrl('https://10.0.0.5/x')).toThrow('outbound_url_invalid');
		expect(() => assertSafeOutboundUrl('https://localhost/x')).toThrow('outbound_url_invalid');
		expect(() => assertSafeOutboundUrl('https://intranet/x')).toThrow('outbound_url_invalid');
		expect(() => assertSafeOutboundUrl('https://metadata.google.internal/x')).toThrow('outbound_url_invalid');
		expect(() => assertSafeOutboundUrl('https://a.local/x')).toThrow('outbound_url_invalid');
	});

	it('拒绝 userinfo 与非法输入', () => {
		expect(() => assertSafeOutboundUrl('https://u:p@example.com/x')).toThrow('outbound_url_invalid');
		expect(() => assertSafeOutboundUrl('')).toThrow('outbound_url_empty');
		expect(() => assertSafeOutboundUrl('not a url')).toThrow('outbound_url_invalid');
	});

	it('AI 接口地址仍要求 443', () => {
		expect(assertSafeBaseUrl('https://api.example.com/v1')).toBe('https://api.example.com/v1');
		expect(() => assertSafeBaseUrl('https://api.example.com:8443/v1')).toThrow('ai_base_url_invalid');
	});
});

describe('超管邮箱判定', () => {
	it('大小写与空格不敏感', () => {
		expect(isAdminEmail({ admin: 'Admin@Example.com' }, 'admin@example.com')).toBe(true);
		expect(isAdminEmail({ admin: 'admin@example.com' }, '  ADMIN@example.com ')).toBe(true);
	});

	it('未配置 admin 时不匹配任何邮箱', () => {
		expect(isAdminEmail({}, 'admin@example.com')).toBe(false);
		expect(isAdminEmail({ admin: '' }, '')).toBe(false);
		expect(isAdminEmail(undefined, 'admin@example.com')).toBe(false);
	});

	it('其它邮箱不匹配', () => {
		expect(isAdminEmail({ admin: 'admin@example.com' }, 'other@example.com')).toBe(false);
	});
});

describe('定长比较', () => {
	it('内容相同为真，长度或内容不同为假', () => {
		expect(timingSafeEqual('abc', 'abc')).toBe(true);
		expect(timingSafeEqual('abc', 'abd')).toBe(false);
		expect(timingSafeEqual('abc', 'abcd')).toBe(false);
		expect(timingSafeEqual('', '')).toBe(true);
	});
});
