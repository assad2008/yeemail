import { describe, it, expect } from 'vitest';
import forwardMime from '../src/utils/forward-mime.js';

const base = {
	accountEmail: 'sender@example.com',
	name: 'Sender',
	receiveEmail: ['to@example.com'],
	subject: 'hi',
	text: 'body',
	html: '<p>body</p>',
	sendType: 'new'
};

describe('MIME 信头注入防护', () => {
	it('显示名中的换行不会注入额外信头', () => {
		const message = forwardMime.build({ ...base, name: 'Evil\r\nBcc: victim@example.com' });
		expect(message).not.toMatch(/^Bcc:/m);
		expect(message).toContain('From: ');
	});

	it('Message-ID 中的换行不会注入额外信头', () => {
		const message = forwardMime.build({ ...base, sendType: 'reply', messageId: '<a@b>\r\nBcc: victim@example.com' });
		expect(message).not.toMatch(/^Bcc:/m);
	});

	it('附件 Content-Type 中的换行不会注入额外信头', () => {
		const message = forwardMime.build({
			...base,
			attachments: [{ type: 'text/plain\r\nBcc: victim@example.com', filename: 'a.txt', content: 'x' }]
		});
		expect(message).not.toMatch(/^Bcc:/m);
	});
});
