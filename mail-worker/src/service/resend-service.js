import emailService from './email-service';
import { emailConst } from '../const/entity-const';

const encoder = new TextEncoder();

function base64ToBytes(value) {
	const normalized = String(value || '').replace(/-/g, '+').replace(/_/g, '/');
	const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
	return Uint8Array.from(atob(padded), ch => ch.charCodeAt(0));
}

// 只处理会改变状态的事件；opened/clicked 这类事件不能把 DELIVERED 降级回 SENT。
const STATUS_BY_EVENT = {
	'email.delivered': emailConst.status.DELIVERED,
	'email.complained': emailConst.status.COMPLAINED,
	'email.bounced': emailConst.status.BOUNCED,
	'email.delivery_delayed': emailConst.status.DELAYED,
	'email.failed': emailConst.status.FAILED
};

const resendService = {

	// 强制校验 Svix 签名：resend_webhook_secret 未配置时一律拒绝。
	// 旧实现在没配密钥时直接 return true，等于任何匿名请求都能改邮件投递状态。
	async verifySignature(c, rawBody) {
		const secret = c.env.resend_webhook_secret;

		if (!secret) {
			console.error('resend webhook: 未配置 resend_webhook_secret，已拒绝未签名事件');
			return false;
		}

		const id = c.req.header('svix-id');
		const timestamp = c.req.header('svix-timestamp');
		const signature = c.req.header('svix-signature');

		if (!id || !timestamp || !signature) {
			return false;
		}

		// Svix 建议容忍 5 分钟时钟偏差，防重放。
		const ts = Number(timestamp);
		if (!Number.isFinite(ts) || Math.abs(Date.now() / 1000 - ts) > 300) {
			return false;
		}

		try {
			const secretBytes = base64ToBytes(String(secret).replace(/^whsec_/, ''));
			const key = await crypto.subtle.importKey('raw', secretBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
			const payload = encoder.encode(`${id}.${timestamp}.${rawBody}`);

			for (const part of String(signature).split(' ')) {
				const [version, sig] = part.split(',');

				if (version !== 'v1' || !sig) {
					continue;
				}

				if (await crypto.subtle.verify('HMAC', key, base64ToBytes(sig), payload)) {
					return true;
				}
			}
		} catch (e) {
			console.error('resend webhook signature error', e);
		}

		return false;
	},

	async webhooks(c, body) {

		const eventType = String(body?.type || '');
		const status = STATUS_BY_EVENT[eventType];

		if (!status) {
			return;
		}

		const resendEmailId = body?.data?.email_id;

		if (!resendEmailId) {
			return;
		}

		const params = {
			resendEmailId,
			status
		};

		if (eventType === 'email.bounced') {
			params.message = JSON.stringify(body?.data?.bounce ?? '');
		} else if (eventType === 'email.failed') {
			params.message = String(body?.data?.failed?.reason || '');
		} else {
			params.message = null;
		}

		const emailRow = await emailService.updateEmailStatus(c, params);

		if (!emailRow) {
			// 未知邮件事件（历史数据、重复投递、测试事件）：记录日志后正常返回，避免 Resend 熔断。
			console.warn(`resend webhook: unknown email_id ${resendEmailId}, type ${eventType}`);
		}

	}
}

export default resendService
