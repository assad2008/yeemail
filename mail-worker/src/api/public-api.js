import app from '../hono/hono';
import result from '../model/result';
import publicService from '../service/public-service';

// 不属于 /public 前缀（那条前缀只认 public token），走普通 JWT 鉴权后再校验超管身份。
app.post('/token/public', async (c) => {
	const data = await publicService.genToken(c);
	return c.json(result.ok(data));
});

app.post('/public/emailList', async (c) => {
	const list = await publicService.emailList(c, await c.req.json());
	return c.json(result.ok(list));
});

app.post('/public/addUser', async (c) => {
	await publicService.addUser(c, await c.req.json());
	return c.json(result.ok());
});
