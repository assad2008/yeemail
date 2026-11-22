import { describe, it, expect } from 'vitest';
import {
	sanitizePreSendResult,
	sanitizeEventResult,
	sanitizeDigest
} from '../src/service/ai/ai-parser.js';

describe('发信前体检结果清洗', () => {
	it('枚举非法值与 HTML 标签被清理', () => {
		const result = sanitizePreSendResult({
			tone: 'angry',
			issues: [
				{ type: 'missing_attachment', severity: 'error', message: '<b>正文提到附件</b>但没加附件' },
				{ type: 'whatever', severity: 'fatal', message: '占位符 xxx 未替换' }
			]
		});
		expect(result.tone).toBe('neutral');
		expect(result.issues[0]).toEqual({
			type: 'missing_attachment',
			severity: 'error',
			message: '正文提到附件但没加附件'
		});
		expect(result.issues[1].type).toBe('other');
		expect(result.issues[1].severity).toBe('warning');
	});

	it('空问题列表与非法结构', () => {
		expect(sanitizePreSendResult(null)).toEqual({ issues: [], tone: 'neutral' });
		expect(sanitizePreSendResult({ issues: 'oops' }).issues).toEqual([]);
	});
});

describe('日程提取结果清洗', () => {
	it('合法时间保留，结束早于开始则清空', () => {
		const event = sanitizeEventResult({
			title: '项目评审',
			start: '2026-11-25T10:00:00',
			end: '2026-11-25T09:00:00',
			location: '会议室 A',
			description: '带材料'
		});
		expect(event.title).toBe('项目评审');
		expect(event.start).toBe('2026-11-25T10:00:00');
		expect(event.end).toBe('');
	});

	it('没有开始时间时返回空日程', () => {
		const event = sanitizeEventResult({ title: '待定', start: '明天下午' });
		expect(event.start).toBe('');
		expect(event.title).toBe('');
	});

	it('时间格式非法直接丢弃', () => {
		expect(sanitizeEventResult({ start: '2026/11/25 10:00' }).start).toBe('');
		expect(sanitizeEventResult({ start: '2026-11-25' }).start).toBe('2026-11-25');
	});
});

describe('每日简报清洗', () => {
	it('移除脚本与标签并截断', () => {
		const text = sanitizeDigest('<script>alert(1)</script>今日共 3 封邮件\n\n• 账单\n• 面试邀请');
		expect(text).not.toContain('alert');
		expect(text).toContain('今日共 3 封邮件');
		expect(sanitizeDigest('x'.repeat(2000)).length).toBe(1000);
	});
});
