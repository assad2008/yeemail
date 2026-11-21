import app from '../hono/hono';
import outboxService from '../service/outbox-service';
import userContext from '../security/user-context';
import result from '../model/result';

app.get('/outbox/list', async (c) => {
	const list = await outboxService.list(c, c.req.query(), userContext.getUserId(c));
	return c.json(result.ok(list));
});

app.post('/outbox/schedule', async (c) => {
	const data = await outboxService.schedule(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.delete('/outbox/delete', async (c) => {
	await outboxService.remove(c, c.req.query(), userContext.getUserId(c));
	return c.json(result.ok());
});

app.post('/outbox/retry', async (c) => {
	const data = await outboxService.retry(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok(data));
});
