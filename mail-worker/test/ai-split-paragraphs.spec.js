import { describe, it, expect } from 'vitest';
import { splitParagraphs } from '../src/service/ai/ai-prompt.js';

const LONG_LINE = '这是一行连续输出的正文，用来模拟转发邮件里没有空行分隔的长文本内容。';

describe('译文分段', () => {
	it('空正文返回空数组', () => {
		expect(splitParagraphs({ text: '' })).toEqual([]);
		expect(splitParagraphs({})).toEqual([]);
	});

	it('按空行切分段落，块内单换行折叠成空格', () => {
		const paragraphs = splitParagraphs({ text: '第一段第一行\n第一段第二行\n\n第二段内容' });
		expect(paragraphs).toEqual(['第一段第一行 第一段第二行', '第二段内容']);
	});

	it('纯链接与纯符号行被过滤', () => {
		const paragraphs = splitParagraphs({ text: '正文内容在这里\nhttps://example.com/a/b/c\n---------\n后续内容' });
		expect(paragraphs).toEqual(['正文内容在这里 后续内容']);
	});

	// 回归：旧实现先过滤空行再按空行切分，整封正文永远只有一段，
	// 超过 6000 字就被整体丢弃，前端表现为「点了翻译没反应」。
	it('超长正文不会被整封丢弃', () => {
		const text = Array.from({ length: 220 }, () => LONG_LINE).join('\n');
		const paragraphs = splitParagraphs({ text });

		expect(paragraphs.length).toBeGreaterThan(1);
		expect(paragraphs.every(item => item.length <= 1200)).toBe(true);
		expect(paragraphs.join('').length).toBeLessThanOrEqual(4500);
	});

	it('单段超长正文按句子切开', () => {
		const sentence = '这是一句用来测试切分的完整句子。';
		const paragraphs = splitParagraphs({ text: sentence.repeat(200) });

		expect(paragraphs.length).toBeGreaterThan(1);
		expect(paragraphs.every(item => item.length <= 1200)).toBe(true);
	});
});
