import app from '../hono/hono';
import contactService from '../service/contact-service';
import userContext from '../security/user-context';
import result from '../model/result';

app.get('/contact/list', async (c) => {
	const list = await contactService.list(c, c.req.query(), userContext.getUserId(c));
	return c.json(result.ok(list));
});

app.get('/contact/page', async (c) => {
	const data = await contactService.page(c, c.req.query(), userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.post('/contact/add', async (c) => {
	const data = await contactService.add(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.put('/contact/update', async (c) => {
	const data = await contactService.update(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok(data));
});

app.delete('/contact/delete', async (c) => {
	await contactService.remove(c, c.req.query(), userContext.getUserId(c));
	return c.json(result.ok());
});

app.post('/contact/record', async (c) => {
	await contactService.record(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok());
});

app.post('/contact/import', async (c) => {
	await contactService.import(c, await c.req.json(), userContext.getUserId(c));
	return c.json(result.ok());
});
