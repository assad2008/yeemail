import app from '../hono/hono';
import emailService from '../service/email-service';
import result from '../model/result';
import userContext from '../security/user-context';
import attService from '../service/att-service';

app.get('/email/list', async (c) => {
	const data = await emailService.list(c, c.req.query(), userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.get('/email/latest', async (c) => {
	const list = await emailService.latest(c, c.req.query(), userContext.getUserId(c));
	return c.json(result.ok(list));
});

app.get('/email/thread', async (c) => {
	const list = await emailService.thread(c, c.req.query(), userContext.getUserId(c));
	return c.json(result.ok(list));
});

app.get('/email/detail', async (c) => {
	const data = await emailService.detail(c, c.req.query(), userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.get('/email/raw', async (c) => {
	const { row, obj } = await emailService.rawInfo(c, c.req.query(), userContext.getUserId(c));
	const subject = String(row.subject || 'message')
		.replace(/[^\x20-\x7E]/g, '_')
		.replace(/["\\\r\n]/g, '')
		.trim()
		.slice(0, 80) || 'message';

	const headers = new Headers({
		'Content-Type': 'message/rfc822',
		'Content-Disposition': `attachment; filename="${subject}.eml"`,
		'Cache-Control': 'private, no-store',
		'X-Content-Type-Options': 'nosniff'
	});
	if (row.rawSize > 0) {
		headers.set('Content-Length', String(row.rawSize));
	}

	return new Response(obj.body, { headers });
});

app.delete('/email/delete', async (c) => {
	await emailService.delete(c, c.req.query(), userContext.getUserId(c));
	return c.json(result.ok());
});

app.get('/email/trashList', async (c) => {
	const data = await emailService.deletedList(c, c.req.query(), userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.put('/email/trashRestore', async (c) => {
	await emailService.restore(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok());
});

app.delete('/email/trashDelete', async (c) => {
	await emailService.physicsDeleteOwn(c, c.req.query(), userContext.getUserId(c));
	return c.json(result.ok());
});

app.delete('/email/trashClear', async (c) => {
	const removed = await emailService.clearDeleted(c, userContext.getUserId(c));
	return c.json(result.ok({ removed }));
});

app.get('/email/attList', async (c) => {
	const attList = await attService.list(c, c.req.query(), userContext.getUserId(c));
	return c.json(result.ok(attList));
});

// 附件在线预览：只对 PDF / 纯文本内联返回，其它类型仍按下载处理。
app.get('/email/attPreview', async (c) => {
	const { row, obj } = await attService.previewInfo(c, c.req.query(), userContext.getUserId(c));
	const previewMime = attService.previewMime(row);
	const filename = encodeURIComponent(row.filename || 'file')
		.replace(/['()*]/g, ch => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`);

	const headers = new Headers({
		'Content-Type': previewMime || 'application/octet-stream',
		'Content-Disposition': `${previewMime ? 'inline' : 'attachment'}; filename*=UTF-8''${filename}`,
		'Cache-Control': 'private, no-store',
		'X-Content-Type-Options': 'nosniff'
	});
	if (row.size) {
		headers.set('Content-Length', String(row.size));
	}

	return new Response(obj.body, { headers });
});

app.post('/email/send', async (c) => {
	const email = await emailService.send(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok(email));
});

app.put('/email/read', async (c) => {
	await emailService.read(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok());
})

app.get('/email/unreadCount', async (c) => {
	const data = await emailService.unreadCounts(c, userContext.getUserId(c));
	// 角标必须是实时值：避免浏览器或 CDN 缓存导致已读后数字不降。
	c.header('Cache-Control', 'no-store');
	return c.json(result.ok(data));
})

app.put('/email/archive', async (c) => {
	const count = await emailService.archive(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok({ count }));
})

