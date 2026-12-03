import app from '../hono/hono';
import result from '../model/result';
import settingService from '../service/setting-service';
import userContext from "../security/user-context";
import BizError from '../error/biz-error';
import { t } from '../i18n/i18n';
import otpSmsService from '../service/otp-sms-service';

function requireSmsAdmin(c) {
	if (!c.env.admin || userContext.getUser(c).email !== c.env.admin) throw new BizError(t('unauthorized'), 403);
}

app.get('/setting/otpSms', async (c) => {
	requireSmsAdmin(c);
	c.header('Cache-Control', 'no-store');
	return c.json(result.ok(await otpSmsService.settings(c.env)));
});

app.get('/setting/otpSms/diagnostics', async c => {
	requireSmsAdmin(c);
	c.header('Cache-Control', 'no-store');
	return c.json(result.ok(await otpSmsService.diagnostics(c.env, c.req.query('q'))));
});

app.post('/setting/otpSms/preview', async c => {
	requireSmsAdmin(c);
	c.header('Cache-Control', 'no-store');
	return c.json(result.ok(await otpSmsService.preview(c.env, await c.req.json())));
});

app.get('/setting/otpSms/history', async (c) => {
	requireSmsAdmin(c);
	c.header('Cache-Control', 'no-store');
	const requestedPage = Number(c.req.query('page') || 1);
	const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
	return c.json(result.ok(await otpSmsService.history(c.env, page)));
});

app.get('/setting/otpSms/history/:id/content', async (c) => {
	requireSmsAdmin(c);
	c.header('Cache-Control', 'no-store');
	const id = Number(c.req.param('id'));
	const content = Number.isSafeInteger(id) && id > 0 ? await otpSmsService.historyContent(c.env, id) : { text: null };
	return c.json(result.ok(content));
});

app.put('/setting/otpSms', async (c) => {
	requireSmsAdmin(c);
	c.header('Cache-Control', 'no-store');
	return c.json(result.ok(await otpSmsService.save(c.env, await c.req.json() ?? {})));
});

app.post('/setting/otpSms/test', async (c) => {
	requireSmsAdmin(c);
	const key = await otpSmsService.enqueueTest(c.env);
	c.executionCtx.waitUntil(otpSmsService.process(c.env, key).catch(() => console.error('测试短信任务处理失败')));
	return c.json(result.ok());
});

app.put('/setting/set', async (c) => {
	await settingService.set(c, await c.req.json());
	return c.json(result.ok());
});

app.get('/setting/query', async (c) => {
	const setting = await settingService.get(c);
	return c.json(result.ok(setting));
});

app.get('/setting/websiteConfig', async (c) => {
	const setting = await settingService.websiteConfig(c);
	return c.json(result.ok(setting));
})

app.put('/setting/setBackground', async (c) => {
	const key = await settingService.setBackground(c, await c.req.json());
	return c.json(result.ok(key));
});

app.delete('/setting/deleteBackground', async (c) => {
	await settingService.deleteBackground(c);
	return c.json(result.ok());
});

app.put('/setting/setLogo', async (c) => {
	const key = await settingService.setLogo(c, await c.req.json());
	return c.json(result.ok(key));
});

app.delete('/setting/deleteLogo', async (c) => {
	await settingService.deleteLogo(c);
	return c.json(result.ok());
});

app.put('/setting/setBlacklist', async (c) => {
	const setting = await settingService.setBlacklist(c, await c.req.json());
	return c.json(result.ok(setting));
})

