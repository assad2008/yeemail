import { describe, expect, it, vi } from 'vitest';
import forwardUtils from '../src/utils/forward-utils.js';

const headers = list => list.map(([key, value]) => ({ key, value }));

describe('forward-utils / provider', () => {
	it('normalizes known providers and rejects unknown ones', () => {
		expect(forwardUtils.normalizeProvider('Gmail')).toBe('gmail');
		expect(forwardUtils.normalizeProvider(' 163 ')).toBe('163');
		expect(forwardUtils.normalizeProvider('sina')).toBe('sina');
		expect(forwardUtils.normalizeProvider('unknown')).toBe('');
		expect(forwardUtils.normalizeProvider('')).toBe('');
	});

	it('keeps the provider catalog in sync with the frontend enum', () => {
		// 前端 mail-vue/src/enums/forward-source-enum.js 必须是同一组 key，
		// 否则新建会报「不支持的代收服务商」。
		expect(forwardUtils.FORWARD_PROVIDER_KEYS.sort()).toEqual(
			['163', 'custom', 'feishu', 'gmail', 'icloud', 'outlook', 'qq', 'sina'].sort()
		);
	});

	it('guesses provider from the original mailbox domain', () => {
		expect(forwardUtils.guessProvider('abc@qq.com')).toBe('qq');
		expect(forwardUtils.guessProvider('abc@vip.qq.com')).toBe('qq');
		expect(forwardUtils.guessProvider('abc@outlook.com')).toBe('outlook');
		expect(forwardUtils.guessProvider('abc@sina.com')).toBe('sina');
		expect(forwardUtils.guessProvider('abc@vip.sina.com')).toBe('sina');
		expect(forwardUtils.guessProvider('abc@feishu.cn')).toBe('feishu');
		expect(forwardUtils.guessProvider('abc@icloud.com')).toBe('icloud');
		expect(forwardUtils.guessProvider('abc@corp.example')).toBe('');
	});

	it('builds a dedicated receive address with the expected shape', () => {
		const address = forwardUtils.buildReceiveEmail('gmail', 'abcd2345', 'pubapp.dev');
		expect(address).toBe('in-gmail-abcd2345@pubapp.dev');
		expect(forwardUtils.isSystemReceiveEmail(address)).toBe(true);
		expect(forwardUtils.isSystemReceiveEmail('abc@pubapp.dev')).toBe(false);
	});

	it('generates unpredictable tokens of the requested length', () => {
		const tokens = new Set();
		for (let i = 0; i < 50; i++) {
			const token = forwardUtils.randomToken();
			expect(token).toHaveLength(8);
			expect(token).toMatch(/^[abcdefghjkmnpqrstuvwxyz23456789]{8}$/);
			tokens.add(token);
		}
		expect(tokens.size).toBeGreaterThan(45);
	});
});

describe('forward-utils / resolveSender', () => {
	it('keeps the original sender for standard automatic forwarding', () => {
		const result = forwardUtils.resolveSender({
			sourceEmail: 'me@qq.com',
			fromAddress: 'billing@github.com',
			fromName: 'GitHub',
			headers: headers([['reply-to', 'support@github.com']])
		});

		expect(result.sendEmail).toBe('billing@github.com');
		expect(result.name).toBe('GitHub');
		expect(result.replyTo).toBe('support@github.com');
		expect(result.restoredFrom).toBe('');
	});

	it('restores the original sender when a proxy rewrites From to the external mailbox', () => {
		const result = forwardUtils.resolveSender({
			sourceEmail: 'me@qq.com',
			fromAddress: 'me@qq.com',
			fromName: 'me',
			headers: headers([['resent-from', '"Jane Doe" <jane@corp.com>']])
		});

		expect(result.sendEmail).toBe('jane@corp.com');
		expect(result.name).toBe('Jane Doe');
		expect(result.restoredFrom).toBe('resent-from');
	});

	it('falls back to Reply-To when no original sender header exists', () => {
		const result = forwardUtils.resolveSender({
			sourceEmail: 'me@qq.com',
			fromAddress: 'me@qq.com',
			headers: headers([['reply-to', 'boss@corp.com']])
		});

		expect(result.sendEmail).toBe('boss@corp.com');
		expect(result.restoredFrom).toBe('reply-to');
	});

	it('never exposes Reply-To that points back to the external mailbox', () => {
		const result = forwardUtils.resolveSender({
			sourceEmail: 'me@qq.com',
			fromAddress: 'news@corp.com',
			headers: headers([['reply-to', 'me@qq.com']])
		});

		expect(result.replyTo).toBe('');
	});
});

describe('forward-utils / detectVerification', () => {
	it('detects the Gmail forwarding confirmation and extracts code plus link', () => {
		const result = forwardUtils.detectVerification({
			provider: 'gmail',
			fromAddress: 'forwarding-noreply@google.com',
			subject: 'Gmail Forwarding Confirmation - Receive Mail from me@qq.com',
			text: 'Confirmation code: 123456789\nhttps://mail-settings.google.com/mail/vf-abc/approve?x=1'
		});

		expect(result).not.toBeNull();
		expect(result.code).toBe('123456789');
		expect(result.link).toContain('mail-settings.google.com');
	});

	it('detects generic forwarded confirmation mail from noreply senders', () => {
		const result = forwardUtils.detectVerification({
			provider: 'qq',
			fromAddress: 'noreply@qq.com',
			subject: '自动转发确认',
			html: '<p>确认码：654321</p><a href="https://mail.qq.com/confirm?token=1">确认</a>'
		});

		expect(result).not.toBeNull();
		expect(result.code).toBe('654321');
		expect(result.link).toContain('mail.qq.com');
	});

	it('ignores ordinary mail so pending sources can auto-activate', () => {
		const result = forwardUtils.detectVerification({
			provider: 'qq',
			fromAddress: 'billing@github.com',
			subject: 'Your invoice is ready',
			text: 'Thanks for your payment.'
		});

		expect(result).toBeNull();
	});
});

describe('forward-utils / matchSourceEmail', () => {
	it('matches the source address in headers or recipients', () => {
		expect(forwardUtils.matchSourceEmail({
			sourceEmail: 'me@qq.com',
			parsedEmail: { to: [{ address: 'in-qq-abcd@pubapp.dev' }] },
			headers: headers([['delivered-to', 'me@qq.com']])
		})).toBe(true);

		expect(forwardUtils.matchSourceEmail({
			sourceEmail: 'me@qq.com',
			parsedEmail: { to: [{ address: 'me@qq.com' }] },
			headers: []
		})).toBe(true);

		expect(forwardUtils.matchSourceEmail({
			sourceEmail: 'me@qq.com',
			parsedEmail: { to: [{ address: 'someone@elsewhere.com' }] },
			headers: headers([['received', 'by mx.pubapp.dev with SMTP id 1']])
		})).toBe(false);
	});
});

describe('forward-utils / detectLoop', () => {
	it('drops mail whose delivery chain already contains the dedicated address twice', () => {
		const result = forwardUtils.detectLoop({
			receiveEmail: 'in-qq-abcd2345@pubapp.dev',
			headers: headers([
				['delivered-to', 'in-qq-abcd2345@pubapp.dev'],
				['x-forwarded-to', 'in-qq-abcd2345@pubapp.dev']
			])
		});

		expect(result.loop).toBe(true);
	});

	it('treats an existing forward hop header as a loop', () => {
		const result = forwardUtils.detectLoop({
			receiveEmail: 'in-qq-abcd2345@pubapp.dev',
			headers: headers([['x-cloudmail-forward-hop', 'in-qq-abcd2345@pubapp.dev']])
		});

		expect(result.loop).toBe(true);
	});

	it('allows a single forward hop in a normal delivery', () => {
		const result = forwardUtils.detectLoop({
			receiveEmail: 'in-qq-abcd2345@pubapp.dev',
			headers: headers([
				['delivered-to', 'in-qq-abcd2345@pubapp.dev'],
				['received', 'from mail.qq.com by mx.pubapp.dev']
			]),
			ownDomains: ['pubapp.dev']
		});

		expect(result.loop).toBe(false);
	});
});

describe('forward-utils / resolveReplyAccountId', () => {
	it('prefers the configured reply account, then the main account', () => {
		expect(forwardUtils.resolveReplyAccountId({ replyAccountId: 7 }, 3)).toBe(7);
		expect(forwardUtils.resolveReplyAccountId({ replyAccountId: 0 }, 3)).toBe(3);
		expect(forwardUtils.resolveReplyAccountId(null, 3)).toBe(3);
	});
});
