import { describe, expect, it } from 'vitest';
import PostalMime from 'postal-mime';
import { detectOtp, isTrustedOtpDelivery, normalizeOtpRules, otpSmsGatewayConfig, readOtpMail, verifiedOtp } from '../src/utils/otp-sms';

describe('OTP SMS eligibility', () => {
	it.each(['012 345', '012-345', '０１２ ３４５'])('joins grouped digits only with evidence: %s', grouped => {
		expect(readOtpMail({ text: 'Verification code: ' + grouped })?.code).toBe('012345');
		expect(readOtpMail({ subject: 'Shipping notice', text: 'Tracking: ' + grouped })).toBeNull();
	});

	it('combines a login subject with a standalone code, including adjacent HTML digit cells', () => {
		const subject = 'Verify your sign-in';
		const html = '<table><tr>' + [...'012345'].map(c => '<td>' + c + '</td>').join('') + '</tr></table>';
		expect(readOtpMail({ subject, text: '012345' })?.code).toBe('012345');
		expect(readOtpMail({ subject, html })?.code).toBe('012345');
		expect(detectOtp({ subject, html, text: '999999' }).reason).toBe('conflict');
		expect(readOtpMail({ subject, html: '<div style="display:none">012345</div>', text: '012345' })).toBeNull();
	});

	it('verifies every model choice against visible candidates and rejects reference numbers', () => {
		const mail = { subject: 'Finish signing in', text: 'Enter 012345 as your temporary key. Support reference 771122.' };
		const review = detectOtp(mail);
		expect(review.reason).toBe('uncertain');
		expect(verifiedOtp(review, '012345')).toBe('012345');
		for (const other of ['771122', '999999', '12345']) expect(verifiedOtp(review, other)).toBe('');
		expect(verifiedOtp(detectOtp({ ...mail, text: 'Verification code: 111111. Verification code: 222222.' }), '111111')).toBe('');
	});
	it('reads a unique code and preserves its leading zeros', () => {
		expect(readOtpMail({ subject: '登录验证码 012345', text: '您的验证码为 012345，2 分钟内有效。' }))
			.toEqual({ code: '012345', ttl: 120 });
		expect(readOtpMail({ subject: 'Your passcode', text: 'A219Z is your verification code. Expires in 3 minutes.' }))
			.toEqual({ code: 'A219Z', ttl: 180 });
	});

	it('reads Cloudflare Access login codes separated from the label by a blank line', () => {
		const text = 'Your Cloudflare Access code\n\n796131\n\nThis code expires after 10 minutes or if you request a new code.\n\nPrefer not to use the code?\nFinish logging in to smsadm.pubapp.dev below.';
		expect(readOtpMail({ subject: 'Your Cloudflare Access code', text })).toEqual({ code: '796131', ttl: 300 });
		expect(readOtpMail({ content: '<p>Your Cloudflare Access code</p><p><strong>796131</strong></p><p>This code expires after 10 minutes or if you request a new code.</p>' }))
			.toEqual({ code: '796131', ttl: 300 });
	});

	it('reads codes after an explanatory sentence, including confirmation code labels', () => {
		expect(readOtpMail({
			subject: 'Your confirmation code',
			content: '<p>To verify your account is safe, please use the following code to enable your new device — it will expire in 30 minutes: </p><table><tr><td data-ncid="code"> 3f5e25 </td></tr></table>'
		})).toEqual({ code: '3f5e25', ttl: 300 });
		expect(readOtpMail({ text: 'Your confirmation code is 123456.' })).toEqual({ code: '123456', ttl: 300 });
	});

	it('excludes quotes, approval emails and ambiguous codes', () => {
		expect(readOtpMail({ content: '<p>Checking in.</p><blockquote>Your verification code is 123456.</blockquote>', text: 'Your verification code is 123456.' })).toBeNull();
		expect(readOtpMail({ subject: 'Gmail Forwarding Confirmation', text: 'Verification code: 123456.' })).toBeNull();
		expect(readOtpMail({ subject: '订单 123456 已发货', text: '取件码 123789。' })).toBeNull();
		expect(readOtpMail({ text: 'Verification code: 123456. Another verification code: 456789.' })).toBeNull();
	});

	it('reads bracketed codes, full-width digits and second-based expiration', () => {
		expect(readOtpMail({ text: '一次性密码：【０１２３４５】。有效期 45 秒。' })).toEqual({ code: '012345', ttl: 45 });
		expect(readOtpMail({ content: '<p>Sign-in code&nbsp;is&nbsp;<b>2026</b>.</p><p>Expires in 30 seconds.</p>' }))
			.toEqual({ code: '2026', ttl: 30 });
		expect(readOtpMail({ text: 'A192B 是您的安全代码。' })).toEqual({ code: 'A192B', ttl: 300 });
		expect(readOtpMail({ subject: 'OTP report', text: 'Our verification code 2026 年统计报告。' })).toBeNull();
		expect(readOtpMail({ subject: 'OTP report', text: 'The latest OTP123456 report is ready.' })).toBeNull();
	});

	it('uses scoped literal templates before built-in rules and skips conflicting matches', () => {
		const rules = normalizeOtpRules([{ sender: ' Code@Issuer.Example ', field: 'subject', template: '[Acme] PIN {code} for sign-in' }]);
		const mail = { subject: '[Acme] PIN 012345 for sign-in', text: 'Security code: 123456.' };
		expect(readOtpMail(mail, rules, 'code@issuer.example')).toEqual({ code: '012345', ttl: 300 });
		expect(readOtpMail(mail, rules, 'other@issuer.example')?.code).toBe('123456');
		expect(readOtpMail({ text: mail.subject }, rules, 'code@issuer.example')).toBeNull();
		expect(readOtpMail({ subject: mail.subject.replace('[Acme]', 'A') }, rules, 'code@issuer.example')).toBeNull();
		expect(readOtpMail({ ...mail, subject: 'Fwd: ' + mail.subject }, rules, 'code@issuer.example')).toBeNull();
		const bodyRules = normalizeOtpRules([{ sender: 'issuer.example', field: 'body', template: 'Access PIN: {code}' }]);
		expect(readOtpMail({ text: 'Access PIN: 012345. Access PIN: 123456.' }, bodyRules, 'code@issuer.example')).toBeNull();
		expect(normalizeOtpRules([{ sender: 'issuer.example', field: 'body', template: '{code}' }])).toBeNull();
	});

	it('uses only the first authentication field even if a later field says Cloudflare verified it', async () => {
		const to = 'in-gmail-test@example.com';
		const from = 'myinbox+caf_=in-gmail-test=example.com@gmail.com';
		const source = { sourceEmail: 'my.inbox@gmail.com', receiveEmail: to };
		const passed = `mx.cloudflare.net; spf=pass smtp.mailfrom=${from}; dmarc=pass header.from=issuer.example`;
		const failed = 'mx.cloudflare.net; spf=fail smtp.mailfrom=gmail.com; dmarc=fail header.from=issuer.example';
		const mime = await PostalMime.parse(`Authentication-Results: ${failed}\r\nAuthentication-Results: ${passed}\r\n\r\nBody`);
		expect(isTrustedOtpDelivery({ to, from }, mime, { email: to }, source, 'issuer.example')).toBe(false);
		const verified = { headers: mime.headers.toReversed() };
		expect(isTrustedOtpDelivery({ to, from }, verified, { email: to }, source, 'issuer.example')).toBe(true);
		expect(isTrustedOtpDelivery({ to, from }, verified, { email: to }, { ...source, sourceEmail: 'other@gmail.com' }, 'issuer.example')).toBe(false);
		expect(isTrustedOtpDelivery({ to, from: 'other@gmail.com' }, verified, { email: to }, source, 'issuer.example')).toBe(false);
	});

	it('accepts an aligned DKIM signature when the sender has no DMARC record', () => {
		const to = 'support@example.com';
		const trusted = 'mx.cloudflare.net; dkim=pass header.d=issuer.example header.s=postal; dmarc=none header.from=issuer.example policy.dmarc=none';
		const mail = headers => ({ headers: [{ key: 'authentication-results', value: headers }] });
		expect(isTrustedOtpDelivery({ to }, mail(trusted), { email: to }, null, 'issuer.example')).toBe(true);
		expect(isTrustedOtpDelivery({ to }, mail(trusted.replace('header.d=issuer.example', 'header.d=attacker.example')), { email: to }, null, 'issuer.example')).toBe(false);
		expect(isTrustedOtpDelivery({ to }, mail(trusted.replace('dmarc=none', 'dmarc=fail')), { email: to }, null, 'issuer.example')).toBe(false);
	});

	it('accepts an aligned DKIM signature for Gmail CAF forwards without DMARC', () => {
		const to = 'in-gmail-test@example.com';
		const from = 'myinbox+caf_=in-gmail-test=example.com@gmail.com';
		const source = { sourceEmail: 'my.inbox@gmail.com', receiveEmail: to };
		const authentication = `mx.cloudflare.net; dkim=pass header.d=issuer.example; dmarc=none header.from=issuer.example; spf=pass smtp.mailfrom=${from}`;
		const headers = [{ key: 'authentication-results', value: authentication }];
		expect(isTrustedOtpDelivery({ to, from }, { headers }, { email: to }, source, 'issuer.example')).toBe(true);
	});

	it('accepts authenticated ordinary mail and checks the original recipient of non-Gmail forwards', () => {
		const to = 'support@example.com';
		const headers = [{ key: 'authentication-results', value: 'mx.cloudflare.net; dmarc=pass header.from=issuer.example' }];
		expect(isTrustedOtpDelivery({ to: 'support+signin@example.com' }, { headers }, { email: to }, null, 'issuer.example')).toBe(true);
		const forwardSource = { sourceEmail: 'support@outlook.com', receiveEmail: to };
		expect(isTrustedOtpDelivery({ to }, { headers, to: [{ address: 'support@outlook.com' }] }, { email: to }, forwardSource, 'issuer.example')).toBe(true);
		expect(isTrustedOtpDelivery({ to }, { headers, to: [{ address: 'unrelated@outlook.com' }] }, { email: to }, forwardSource, 'issuer.example')).toBe(false);
	});

	it('trusts Resent-From forwards when SPF passes for the source domain', () => {
		const to = 'in-custom-p6g9jgtg@wangjiang.me';
		const source = { sourceEmail: 'assad2008@sina.com', receiveEmail: to };
		const authentication = 'mx.cloudflare.net; dkim=pass header.d=sina.com header.s=201208; dkim=pass header.d=namecheap.com header.s=s1; dmarc=pass header.from=namecheap.com policy.dmarc=reject; spf=none smtp.helo=mail3-167.sinamail.sina.com.cn; spf=pass smtp.mailfrom="assad2008+==aw4ty3vzdg9tlxa2zzlqz3rnqhdhbmdqawfuzy5tzq====@sina.com"';
		const headers = [
			{ key: 'authentication-results', value: authentication },
			{ key: 'resent-from', value: 'assad2008@sina.com' },
			{ key: 'resent-to', value: to }
		];
		expect(isTrustedOtpDelivery({ to }, { headers }, { email: to }, source, 'namecheap.com')).toBe(true);
		expect(isTrustedOtpDelivery({ to }, { headers }, { email: to }, { ...source, sourceEmail: 'other@sina.com' }, 'namecheap.com')).toBe(false);
		const failed = [{ ...headers[0], value: authentication.replace('spf=pass', 'spf=fail') }, headers[1], headers[2]];
		expect(isTrustedOtpDelivery({ to }, { headers: failed }, { email: to }, source, 'namecheap.com')).toBe(false);
		expect(isTrustedOtpDelivery({ to }, { headers }, { email: to }, source, 'other.example')).toBe(false);
	});

	it('constructs the documented endpoint only for a configured HTTPS gateway', () => {
		expect(otpSmsGatewayConfig({ OTP_SMS_GATEWAY_URL: 'https://sms.example.com/', OTP_SMS_DEVICE_KEY: 'fixture' }))
			.toEqual({ gateway: { key: 'fixture', outbox: 'https://sms.example.com/api/v1/outbox' } });
		expect(otpSmsGatewayConfig({ OTP_SMS_GATEWAY_URL: 'http://sms.example.com', OTP_SMS_DEVICE_KEY: 'fixture' }))
			.toEqual({ error: 'otpSmsGatewayUrlInvalid' });
		const protectedGateway = { OTP_SMS_GATEWAY_URL: 'https://sms-api.pubapp.dev', OTP_SMS_DEVICE_KEY: 'fixture' };
		expect(otpSmsGatewayConfig(protectedGateway)).toEqual({ error: 'otpSmsAccessMissing' });
		expect(otpSmsGatewayConfig({
			...protectedGateway, OTP_SMS_ACCESS_CLIENT_ID: 'access-id', OTP_SMS_ACCESS_CLIENT_SECRET: 'access-secret'
		}).gateway).toMatchObject({ accessId: 'access-id', accessSecret: 'access-secret' });
	});
});
