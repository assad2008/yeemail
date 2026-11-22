import { describe, it, expect } from 'vitest';
import {
	parseStrictJson,
	estimateTokens,
	extractCodeRegex,
	parseAuthSummary,
	verifyMagicLink,
	isCrossDomainLink,
	sanitizeInboundResult,
	normalizeOtp,
	sanitizeReplies,
	sanitizeSearchFilters
} from '../src/service/ai/ai-parser.js';
import { assertSafeBaseUrl } from '../src/service/ai/ai-url.js';

describe('AI 输出解析', () => {
	it('剥离 markdown 代码块与前后说明', () => {
		const raw = '分析结果如下：\n```json\n{"summary":"账单已出","category":"billing"}\n```\n希望有帮助';
		expect(parseStrictJson(raw)).toEqual({ summary: '账单已出', category: 'billing' });
	});

	it('截取最外层对象', () => {
		expect(parseStrictJson('prefix {"a":1} suffix')).toEqual({ a: 1 });
	});

	it('非法输入返回 null', () => {
		expect(parseStrictJson('not json')).toBeNull();
		expect(parseStrictJson('')).toBeNull();
	});

	it('对象原样返回', () => {
		const value = { a: 1 };
		expect(parseStrictJson(value)).toBe(value);
	});
});

describe('Token 估算', () => {
	it('中文按 1.5 倍、英文按 4 字符', () => {
		expect(estimateTokens('你好世界')).toBe(6);
		expect(estimateTokens('hello world')).toBe(3);
		expect(estimateTokens('')).toBe(0);
	});
});

describe('验证码正则', () => {
	it('命中中文验证码语义', () => {
		expect(extractCodeRegex('登录验证', '您的验证码是：483920，5 分钟内有效')).toBe('483920');
	});

	it('命中英文语义', () => {
		expect(extractCodeRegex('', 'Your verification code is A1B2C3')).toBe('A1B2C3');
	});

	it('没有意图词就不猜数字', () => {
		expect(extractCodeRegex('订单通知', '订单号 12345678 已发货')).toBe('');
	});

	it('纯年份不当验证码', () => {
		expect(extractCodeRegex('验证码', '验证码有效期至 2026 年')).toBe('');
	});

	it('长度不在 4-8 的串丢弃', () => {
		expect(normalizeOtp('123')).toBe('');
		expect(normalizeOtp('123456789')).toBe('');
		expect(normalizeOtp('12 34 56')).toBe('123456');
	});
});

describe('发件认证摘要', () => {
	it('解析 spf/dkim/dmarc', () => {
		const headers = JSON.stringify({
			'authentication-results': 'mx.example.com; spf=pass smtp.mailfrom=a@b.com; dkim=fail header.d=b.com; dmarc=pass'
		});
		expect(parseAuthSummary(headers)).toBe('spf=pass; dkim=fail; dmarc=pass');
	});

	it('缺失时返回空串', () => {
		expect(parseAuthSummary('{}')).toBe('');
		expect(parseAuthSummary(null)).toBe('');
	});
});

describe('magic link 二次核验', () => {
	const html = '<a href="https://login.example.com/verify?uid=1&amp;t=abc">点此验证</a>';

	it('实体编码后的链接可以匹配原文', () => {
		const result = verifyMagicLink('https://login.example.com/verify?uid=1&t=abc', { html, text: '' });
		expect(result.ok).toBe(true);
	});

	it('原文里没有的链接一律拒绝', () => {
		const result = verifyMagicLink('https://evil.example.com/steal', { html, text: '' });
		expect(result.ok).toBe(false);
	});

	it('http 链接不采纳', () => {
		const result = verifyMagicLink('http://login.example.com/verify', { html, text: '' });
		expect(result.ok).toBe(false);
	});

	it('跨域链接可被标记', () => {
		expect(isCrossDomainLink('https://click.mailer.com/x', 'notice@bank.com')).toBe(true);
		expect(isCrossDomainLink('https://login.bank.com/x', 'notice@bank.com')).toBe(false);
	});
});

describe('入站结果白名单清洗', () => {
	const context = {
		subject: '您的验证码',
		bodyText: '验证码 483920',
		fromAddress: 'notice@bank.com',
		html: '<a href="https://login.bank.com/verify">verify</a>',
		text: 'https://login.bank.com/verify'
	};

	it('枚举非法值回退，风险为 safe 时清空原因', () => {
		const value = sanitizeInboundResult({
			summary: '<b>账单</b> 已出',
			category: 'unknown',
			priority: 'urgent',
			phishing_risk: 'danger',
			phishing_reason: '<script>alert(1)</script>仿冒银行'
		}, context);

		expect(value.summary).toBe('账单 已出');
		expect(value.category).toBe('notification');
		expect(value.priority).toBe('normal');
		expect(value.phishingRisk).toBe('danger');
		expect(value.phishingReason).toBe('仿冒银行');
	});

	it('magic link 必须能在原文中找到', () => {
		const value = sanitizeInboundResult({ magic_link: 'https://login.bank.com/verify' }, context);
		expect(value.magicLink).toBe('https://login.bank.com/verify');
		expect(value.magicLinkCrossDomain).toBe(0);

		const fake = sanitizeInboundResult({ magic_link: 'https://evil.com/verify' }, context);
		expect(fake.magicLink).toBe('');
	});

	it('没有验证码语义时丢弃 AI 提取的数字', () => {
		const value = sanitizeInboundResult({ otp_code: '123456' }, {
			subject: '订单通知',
			bodyText: '订单号 123456 已发货',
			fromAddress: 'shop@example.com'
		});
		expect(value.otpCode).toBe('');
	});
});

describe('快捷回复清洗', () => {
	it('去掉编号/引号并去重限长', () => {
		const replies = sanitizeReplies({
			replies: ['1. 收到，我稍后处理。', '"收到，我稍后处理。"', '<b>好的</b>，谢谢！']
		});
		expect(replies).toEqual(['收到，我稍后处理。', '好的，谢谢！']);
	});

	it('非法结构返回空数组', () => {
		expect(sanitizeReplies(null)).toEqual([]);
		expect(sanitizeReplies({ replies: 'oops' })).toEqual([]);
	});
});

describe('自然语言搜索条件清洗', () => {
	it('白名单字段与日期校正', () => {
		const filters = sanitizeSearchFilters({
			text: '发票',
			searchType: 'senderAddress',
			startDate: '2026-10-31',
			endDate: '2026-10-01',
			hasAtt: 1,
			unreadOnly: '1',
			starredOnly: 0,
			domain: '@aliyun.com',
			archived: '',
			tags: ['关键词: 发票', '有附件'],
			sql: 'DROP TABLE email'
		});

		expect(filters.startDate).toBe('2026-10-01');
		expect(filters.endDate).toBe('2026-10-31');
		expect(filters.domain).toBe('aliyun.com');
		expect(filters.tags.length).toBe(2);
		expect(filters.sql).toBeUndefined();
	});

	it('非法枚举回退默认值', () => {
		const filters = sanitizeSearchFilters({
			searchType: 'union select',
			startDate: '2025-13-40',
			hasAtt: 'x',
			domain: 'not a domain'
		});
		expect(filters.searchType).toBe('subject');
		expect(filters.startDate).toBe('');
		expect(filters.hasAtt).toBe(0);
		expect(filters.domain).toBe('');
	});
});

describe('AI 接口地址校验（SSRF）', () => {
	it('接受 https 公网地址', () => {
		expect(assertSafeBaseUrl('https://api.deepseek.com/v1/')).toBe('https://api.deepseek.com/v1');
	});

	it('拒绝 http 与内网地址', () => {
		expect(() => assertSafeBaseUrl('http://api.deepseek.com/v1')).toThrow();
		expect(() => assertSafeBaseUrl('https://127.0.0.1/v1')).toThrow();
		expect(() => assertSafeBaseUrl('https://192.168.1.10/v1')).toThrow();
		expect(() => assertSafeBaseUrl('https://llm.internal/v1')).toThrow();
		expect(() => assertSafeBaseUrl('https://localhost:8080/v1')).toThrow();
	});
});
