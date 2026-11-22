import app from '../hono/hono';
import forwardSourceService from '../service/forward-source-service';
import userContext from '../security/user-context';
import result from '../model/result';

app.get('/forwardSource/list', async (c) => {
	const list = await forwardSourceService.list(c, userContext.getUserId(c));
	return c.json(result.ok(list));
});

app.post('/forwardSource/create', async (c) => {
	const source = await forwardSourceService.create(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok(source));
});

app.put('/forwardSource/update', async (c) => {
	const source = await forwardSourceService.update(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok(source));
});

app.post('/forwardSource/resetAddress', async (c) => {
	const data = await forwardSourceService.resetAddress(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.put('/forwardSource/markActive', async (c) => {
	const data = await forwardSourceService.markActive(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.delete('/forwardSource/delete', async (c) => {
	await forwardSourceService.remove(c, c.req.query(), userContext.getUserId(c));
	return c.json(result.ok());
});
