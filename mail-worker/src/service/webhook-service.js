import { assertSafeOutboundUrl } from './ai/ai-url';

const WEBHOOK_TIMEOUT_MS = 10000;
const MAX_WEBHOOK_RETRY = 5;

const webhookService = {

	async sendEmail(c, emailRow, webhookUrl, retry = 0, webhookSecret) {

		// 发送侧再校验一次：历史数据里可能已经存了内网地址或 http://。
		let target = '';

		try {
			target = assertSafeOutboundUrl(webhookUrl);
		} catch (e) {
			console.error(`Webhook 地址不安全，已跳过: ${e.message}`);
			return;
		}

		if (!target) {
			return;
		}

		retry = Number(retry);
		if (!Number.isFinite(retry) || retry < 0) {
			retry = 0;
		}
		// 重试次数必须钳位：旧实现按配置值循环，retry=100000 会把收信流程挂死。
		retry = Math.min(Math.trunc(retry), MAX_WEBHOOK_RETRY);

		const headers = {
			'Content-Type': 'application/json'
		};

		if (webhookSecret) {
			headers['Authorization'] = webhookSecret;
		}

		const body = JSON.stringify({
			emailId: emailRow.emailId,
			sendEmail: emailRow.sendEmail,
			sendName: emailRow.name,
			toEmail: emailRow.toEmail,
			toName: emailRow.toName,
			subject: emailRow.subject,
			text: emailRow.text,
			content: emailRow.content,
			code: emailRow.code,
			createTime: emailRow.createTime
		});

		let lastError = '';

		for (let i = 0; i <= retry; i++) {
			try {
				const res = await fetch(target, {
					method: 'POST',
					headers,
					body,
					// 不跟随跳转：避免被 3xx 转发到内网或第三方，顺带把正文与密钥带走。
					redirect: 'manual',
					signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS)
				});

				if (res.ok) {
					return;
				}

				lastError = `status: ${res.status} response: ${await res.text()}`;
			} catch (e) {
				lastError = e.message;
			}
		}

		console.error(`Webhook 推送失败: ${lastError}`);
	}

};

export default webhookService;
