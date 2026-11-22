import app from '../hono/hono';
import labelService from '../service/label-service';
import result from '../model/result';
import userContext from '../security/user-context';

app.get('/label/list', async (c) => {
	const list = await labelService.list(c, userContext.getUserId(c));
	return c.json(result.ok(list));
});

app.post('/label/save', async (c) => {
	const label = await labelService.save(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok(label));
});

app.delete('/label/delete', async (c) => {
	await labelService.remove(c, c.req.query(), userContext.getUserId(c));
	return c.json(result.ok());
});

app.post('/label/assign', async (c) => {
	const count = await labelService.assign(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok({ count }));
});

app.post('/label/folder', async (c) => {
	const count = await labelService.setFolder(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok({ count }));
});
