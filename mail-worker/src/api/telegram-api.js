import app from '../hono/hono';
import telegramService from '../service/telegram-service';

app.get('/telegram/getEmail/:token', async (c) => {
	// 预览页只放行带本次 nonce 的内联脚本，邮件正文里的 <script> 无法执行。
	const nonce = crypto.randomUUID().replace(/-/g, '');
	const content = await telegramService.getEmailContent(c, { ...c.req.param(), nonce });

	// 预览内容是一封私有邮件，不能进共享缓存。
	c.header('Cache-Control', 'private, no-store');
	c.header('Content-Security-Policy', `default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none'`);
	c.header('X-Content-Type-Options', 'nosniff');
	c.header('Referrer-Policy', 'no-referrer');
	return c.html(content)
});
