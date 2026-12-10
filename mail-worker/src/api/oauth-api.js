import app from '../hono/hono';
import result from "../model/result";
import oauthService from "../service/oauth-service";

// 授权跳转前取一次 state：短期有效、由 jwt_secret 签名。
app.get('/oauth/state', async (c) => {
	const data = await oauthService.issueState(c);
	return c.json(result.ok(data));
});

app.post('/oauth/github/login', async (c) => {
	const loginInfo = await oauthService.githubLogin(c, await c.req.json());
	return c.json(result.ok(loginInfo))
});

app.post('/oauth/google/login', async (c) => {
	const loginInfo = await oauthService.googleLogin(c, await c.req.json());
	return c.json(result.ok(loginInfo))
});

app.put('/oauth/bindUser', async (c) => {
	const loginInfo = await oauthService.bindUser(c, await c.req.json());
	return c.json(result.ok(loginInfo))
})
