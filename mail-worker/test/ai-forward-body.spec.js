import { describe, it, expect } from 'vitest';
import { extractCleanBody, splitParagraphs } from '../src/service/ai/ai-prompt.js';

const GMAIL_FORWARD = `*Best Regards！ =====================================**Wang Jiang*

*My HomePage: https://wj.pe <https://wj.pe>*
*My Twitter:http://twitter.com/assad2008*

---------- Forwarded message ---------
发件人： GitHub <no-reply@github.com>
Date: 2026年11月18日周三 23:00
Subject: Join Universe Under the Hood: Live demos + Q&A
To: <rlk002@gmail.com>

Discover how GitHub’s latest innovations give developers more control over what ships.
Join us on December 4th for live demos and a Q&A with the platform team.`;

describe('转发邮件正文清洗', () => {
	it('丢掉转发者签名与转发头，只留真正正文', () => {
		const body = extractCleanBody({ text: GMAIL_FORWARD }, 4000);

		expect(body.startsWith('Discover how GitHub')).toBe(true);
		expect(body).not.toContain('Best Regards');
		expect(body).not.toContain('My HomePage');
		expect(body).not.toContain('发件人');
		expect(body).not.toContain('Subject:');
		expect(body).toContain('Join us on December 4th');
	});

	it('英文邮件头同样剥离', () => {
		const text = `FYI

---------- Forwarded message ---------
From: GitHub <no-reply@github.com>
Sent: Tuesday, November 18, 2026 11:00 PM
To: rlk002@gmail.com
Subject: Live demos + Q&A

The real body starts here and it is long enough to survive the 40 character guard.`;
		const body = extractCleanBody({ text }, 4000);

		expect(body.startsWith('FYI')).toBe(true);
		expect(body).not.toContain('From: GitHub');
		expect(body).not.toContain('Subject: Live demos');
		expect(body).toContain('The real body starts here');
	});

	it('转发前的普通说明保留', () => {
		const text = `这个活动你可能感兴趣，我先转给你，需要的话一起报名。

---------- Forwarded message ---------
发件人： GitHub <no-reply@github.com>
Date: 2026年11月18日周三 23:00
Subject: Live demos + Q&A

正文第一句话在这里，后面还有更多内容足以通过长度检查并保留下来。`;
		const body = extractCleanBody({ text }, 4000);

		expect(body).toContain('这个活动你可能感兴趣');
		expect(body).not.toContain('发件人：');
		expect(body).toContain('正文第一句话在这里');
	});

	it('中文「转发的邮件」标记同样处理', () => {
		const text = `---------- 转发的邮件 ----------
发件人： 我享云 <duwoxyz@gmail.com>
发送时间： 2026年11月13日 21:19
收件人： <rlk002@gmail.com>
主题： 我享云邮箱验证码

您的验证码是 999344，5 分钟内有效。如非本人操作请忽略本邮件。`;
		const body = extractCleanBody({ text }, 4000);

		expect(body.startsWith('您的验证码是 999344')).toBe(true);
		expect(body).not.toContain('发送时间');
		expect(body).not.toContain('主题：');
	});

	it('只有转发头没有正文时保持原样', () => {
		const text = `---------- Forwarded message ---------
发件人： GitHub <no-reply@github.com>
Date: 2026年11月18日周三 23:00
Subject: 空转发`;
		const body = extractCleanBody({ text }, 4000);

		expect(body).toContain('发件人');
	});

	it('普通回复的引用链仍然被切掉', () => {
		const text = `${'我的回复内容，比较长一些。'.repeat(20)}\n\n-----Original Message-----\n${'被引用的原文'.repeat(10)}`;
		const body = extractCleanBody({ text }, 4000);

		expect(body).toContain('我的回复内容');
		expect(body).not.toContain('被引用的原文');
	});
});

describe('转发邮件分段', () => {
	it('分段结果里不会再出现签名与邮件头', () => {
		const paragraphs = splitParagraphs({ text: GMAIL_FORWARD });
		const joined = paragraphs.join('\n');

		expect(paragraphs.length).toBeGreaterThan(0);
		expect(joined).toContain('Discover how GitHub');
		expect(joined).not.toContain('Best Regards');
		expect(joined).not.toContain('发件人：');
	});
});
