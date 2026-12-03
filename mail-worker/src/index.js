import app from './hono/webs';
import { email } from './email/email';
import userService from './service/user-service';
import verifyRecordService from './service/verify-record-service';
import emailService from './service/email-service';
import outboxService from './service/outbox-service';
import otpSmsService from './service/otp-sms-service';
import r2Service from './service/r2-service';
import oauthService from './service/oauth-service';
import analysisService from './service/analysis-service';
import aiDigestService from './service/ai/ai-digest-service';
import aiMaintenance from './service/ai/ai-maintenance';
import { handleWsUpgrade } from './websocket/connect';
import proxyService from './service/proxy-service';
export { MailHub } from './websocket/hub'; // Durable Object 必须从 Worker 入口导出
export default {
	 async fetch(req, env, ctx) {

		const url = new URL(req.url)

		// WebSocket：浏览器连 /realtime，转到 MailHub Durable Object
		if (url.pathname === '/realtime') {
			return handleWsUpgrade(req, env);
		}

		// 邮件图片代理：校验链接签名后，由 Worker 代拉外链图。
		if (url.pathname === '/proxy') {
			return proxyService.fetchImage(env, url.searchParams);
		}

		if (url.pathname.startsWith('/api/')) {
			url.pathname = url.pathname.replace('/api', '')
			req = new Request(url.toString(), req)
			return app.fetch(req, env, ctx);
		}

		if (url.pathname.startsWith('/oss/')) {
			const key = url.pathname.slice('/oss/'.length);
			// 原始邮件只允许通过鉴权接口 /api/email/raw 读取。
			if (key.startsWith('raw/')) {
				return new Response('Not Found', { status: 404 });
			}
			const resp = await r2Service.toObjResp({ env }, key);
			return resp || new Response('Not Found', { status: 404 });
		}

		 if (['/static/','/attachments/'].some(p => url.pathname.startsWith(p))) {
			 const resp = await r2Service.toObjResp({ env }, url.pathname.substring(1));
			 return resp || new Response('Not Found', { status: 404 });
		 }

		return env.assets.fetch(req);
	},
	email: email,
	async scheduled(c, env, ctx) {
		if (c.cron === '* * * * *') {
			if (env.OTP_SMS_GATEWAY_URL) {
				ctx.waitUntil(otpSmsService.processDue(env).catch(() => console.error('验证码短信定时任务失败')));
			}
			await outboxService.processDue({ env });
			return;
		}

		if (c.cron === '*/30 * * * *') {
			await analysisService.refreshEchartsCache({ env })
			return;
		}

		// 小时级：命中配置小时时生成每日 AI 简报（KV 去重保证每人每天一次）。
		if (c.cron === '0 * * * *') {
			try {
				await aiMaintenance.run({ env });
				await aiDigestService.runHourly({ env });
			} catch (e) {
				console.error('AI 定时任务失败:', e);
			}
		}

		await verifyRecordService.clearRecord({ env })
		await userService.resetDaySendCount({ env })
		await emailService.completeReceiveAll({ env })
		await emailService.autoClean({ env })
		await emailService.purgeDeleted({ env })
		await emailService.cleanupRawEmails({ env })
		await analysisService.refreshEchartsCache({ env })
		await oauthService.clearNoBindOathUser({ env })
	},
};
