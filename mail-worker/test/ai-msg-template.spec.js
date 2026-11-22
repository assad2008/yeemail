import { describe, it, expect } from 'vitest';
import emailMsgTemplate from '../src/template/email-msg.js';

const email = {
	subject: '登录提醒',
	name: '银行',
	sendEmail: 'notice@bank.com',
	toEmail: 'me@example.com',
	code: '',
	text: '正文',
	content: ''
};

describe('Telegram 消息模板', () => {
	it('摘要里的 & 必须转义，否则 sendMessage 会 400', () => {
		const message = emailMsgTemplate(email, 'show', 'show', 'hide', {
			summary: 'A & B <script>',
			phishingRisk: 'safe'
		});
		expect(message).toContain('A &amp; B &lt;script&gt;');
		expect(message).not.toMatch(/A & B/);
	});

	it('风险邮件追加提示', () => {
		const message = emailMsgTemplate(email, 'show', 'show', 'hide', {
			summary: '请立即验证',
			phishingRisk: 'danger',
			phishingReason: '仿冒银行'
		});
		expect(message).toContain('高风险邮件');
		expect(message).toContain('仿冒银行');
	});

	it('没有正则验证码时展示 AI 验证码', () => {
		const message = emailMsgTemplate(email, 'hide', 'hide', 'hide', { otpCode: '483920' });
		expect(message).toContain('483920');
	});

	it('已有 email.code 时不重复展示', () => {
		const message = emailMsgTemplate({ ...email, code: '111111' }, 'hide', 'hide', 'hide', { otpCode: '483920' });
		expect(message).not.toContain('483920');
	});

	it('未启用 AI 时保持原有结构', () => {
		const message = emailMsgTemplate(email, 'show', 'show', 'hide');
		expect(message).toContain('<b>登录提醒</b>');
		expect(message).not.toContain('✨');
	});
});
