import resendService from '../service/resend-service';
import app from '../hono/hono';

app.post('/webhooks', async (c) => {
	try {
		// 签名覆盖原始报文，必须先取 text 再解析 JSON。
		const rawBody = await c.req.text();

		if (!await resendService.verifySignature(c, rawBody)) {
			return c.text('invalid signature', 401);
		}

		await resendService.webhooks(c, JSON.parse(rawBody));

		return c.text('success', 200)
	} catch (e) {
		console.error('resend webhook error', e);
		return c.text('webhook error', 500)
	}
})
