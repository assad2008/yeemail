import { inboxOtpEnabled } from '../../utils/otp-sms';
import settingService from '../setting-service';
import aiProvider from './ai-provider';
import aiPrompt from './ai-prompt';
import aiParser from './ai-parser';
import aiRepo from './ai-repo';
import aiQuota from './ai-quota';
import { aiActionConst, aiStatusConst, aiSwitchConst } from '../../const/ai-const';
import { notifyEmailAiWs } from '../../websocket/notify';
import ruleService from '../rule-service';
import aiSemanticService from './ai-semantic-service';

const GLOBAL_INBOUND_DEFAULT = 300;

function fromAddress(email) {
	return (email?.from?.address || '').trim();
}

function excludeDomains(setting) {
	return String(setting.aiExcludeDomains || '')
		.split(',')
		.map(item => item.trim().toLowerCase())
		.filter(Boolean);
}

export function isExcluded(setting, email) {
	const list = excludeDomains(setting);
	if (list.length === 0) {
		return false;
	}
	const address = fromAddress(email).toLowerCase();
	const domain = address.includes('@') ? address.slice(address.lastIndexOf('@') + 1) : '';
	return list.some(item => item === address || item === domain);
}

const aiInbound = {
	// 写库失败只记录日志：AI 是增强能力，不能把收信/请求打挂。
	async safeWrite(fn) {
		try {
			await fn();
			return true;
		} catch (error) {
			console.warn('ai inbound db write failed:', error?.message);
			return false;
		}
	},

	// 挂到 ctx.waitUntil：收信主流程只等正则，不等模型。
	schedule(c, ctx, params) {
		const task = this.process(c, ctx, params).catch(error => {
			console.warn('ai inbound failed:', error?.message || error);
			return null;
		});
		if (ctx && typeof ctx.waitUntil === 'function') {
			ctx.waitUntil(task);
		}
		return task;
	},

	async process(c, ctx, { emailRow, email, headersJson, onOtp }) {
		const emailId = Number(emailRow?.emailId);
		const userId = Number(emailRow?.userId || 0);
		if (!emailId || userId <= 0) {
			// 无人收件的邮件不消耗 AI 预算。
			return null;
		}

		let setting;
		try {
			setting = await settingService.query(c);
		} catch (error) {
			console.warn('ai inbound skipped: setting unavailable', error?.message);
			return null;
		}

		// 自动分析总开关关闭、或引擎未配置时完全不写入任何行。
		if (Number(setting.aiInboundSwitch) !== aiSwitchConst.OPEN) {
			return null;
		}
		if (!aiProvider.isConfigured(setting, c.env)) {
			return null;
		}

		if (isExcluded(setting, email)) {
			await this.safeWrite(() => aiRepo.insertSkipped(c, { emailId, userId, reason: 'exclude_domain' }));
			return null;
		}

		const body = aiPrompt.extractCleanBody({
			text: email?.text || emailRow?.text || '',
			html: email?.html || emailRow?.content || ''
		});

		if (!body) {
			await this.safeWrite(() => aiRepo.insertSkipped(c, { emailId, userId, reason: 'empty_body' }));
			return null;
		}

		const limits = await aiQuota.roleLimits(c, userId);
		const globalLimit = Number(setting.aiInboundDailyLimit);
		let consumed = false;
		try {
			consumed = await aiQuota.consumeInbound(c, {
				userId,
				userLimit: limits.inbound,
				globalLimit: Number.isFinite(globalLimit) ? globalLimit : GLOBAL_INBOUND_DEFAULT
			});
		} catch (error) {
			// 未执行 /init 的旧库缺表时直接跳过，绝不影响收信。
			console.warn('ai inbound quota failed:', error?.message);
			return null;
		}

		if (!consumed) {
			await this.safeWrite(() => aiRepo.insertSkipped(c, { emailId, userId, reason: 'quota' }));
			return null;
		}

		const prepared = await this.safeWrite(() => aiRepo.insertPending(c, { emailId, userId }));
		if (!prepared) {
			await aiQuota.refundInbound(c, {
				userId,
				globalLimit: Number.isFinite(globalLimit) ? globalLimit : GLOBAL_INBOUND_DEFAULT
			}).catch(() => {});
			return null;
		}

		const authSummary = aiParser.parseAuthSummary(headersJson);
		const messages = aiPrompt.buildInboundMessages({
			from: fromAddress(email),
			subject: email?.subject || emailRow?.subject || '',
			authSummary,
			body
		});

		const started = Date.now();
		let provider = '';
		let model = '';
		let billed = false;
		let usage = null;

		try {
			const result = await aiProvider.chatJson(c, {
				tier: 'fast',
				messages,
				maxTokens: 400,
				temperature: 0.1
			});
			// 模型已经响应即视为已计费，后续解析失败也不再退额度。
			billed = true;
			provider = result.provider;
			model = result.model;
			usage = result.usage;

			const raw = aiParser.parseStrictJson(result.text);
			if (!raw || typeof raw !== 'object') {
				// 模型没按要求返回 JSON：算失败而不是写一条空摘要。
				throw new Error('ai_invalid_json');
			}
			const value = aiParser.sanitizeInboundResult(raw, {
				html: email?.html || emailRow?.content || '',
				text: email?.text || emailRow?.text || '',
				subject: email?.subject || emailRow?.subject || '',
				bodyText: body,
				fromAddress: fromAddress(email)
			});

			onOtp?.({ otpCode: value.otpCode });
			await aiRepo.saveResult(c, emailId, { ...value, model });

			// 分类规则：只允许归档/标已读，且失败不影响收信与 AI 结果。
			await ruleService.applyAiCategoryRules(c, emailRow, value.category, email);

			// 语义索引：未配置 Vectorize 绑定或开关关闭时自动跳过。
			if (aiSemanticService.isEnabled(setting, c.env)) {
				await aiSemanticService.indexEmail(c, emailRow, value.summary);
			}

			// 入站正则没提出来、AI 提出来了，再回填一次。
			if (value.otpCode && !emailRow.code && inboxOtpEnabled(setting.aiCode, setting.aiCodeFilter, email)) {
				await this.safeWrite(() => c.env.db.prepare(
					`UPDATE email SET code = ?1 WHERE email_id = ?2 AND code = ''`
				).bind(value.otpCode, emailId).run());
			}

			notifyEmailAiWs(c.env, {
				userId,
				emailId,
				meta: { ...value, model, status: aiStatusConst.DONE }
			}, ctx);

			await aiRepo.upsertUsage(c, {
				userId,
				day: aiQuota.dayKey(),
				action: aiActionConst.INBOUND,
				provider,
				model,
				requestCount: 1,
				successCount: 1,
				promptTokens: result.usage.promptTokens,
				completionTokens: result.usage.completionTokens,
				totalTokens: result.usage.totalTokens,
				estimatedCount: result.usage.estimated ? 1 : 0,
				latencyMsSum: result.latencyMs
			}).catch(error => console.warn('ai usage write failed:', error?.message));

			return { ...value, model, status: aiStatusConst.DONE };
		} catch (error) {
			const message = String(error?.message || error).slice(0, 200);
			console.warn('ai inbound inference failed:', message);
			await this.safeWrite(() => aiRepo.markStatus(c, emailId, aiStatusConst.FAILED, message));
			// 只有「根本没拿到模型响应」才退额度；解析失败说明上游已计费。
			if (!billed) {
				await aiQuota.refundInbound(c, {
					userId,
					globalLimit: Number.isFinite(globalLimit) ? globalLimit : GLOBAL_INBOUND_DEFAULT
				}).catch(() => {});
			}
			await aiRepo.upsertUsage(c, {
				userId,
				day: aiQuota.dayKey(),
				action: aiActionConst.INBOUND,
				provider: provider || setting.aiProvider,
				model,
				requestCount: 1,
				failCount: 1,
				promptTokens: usage?.promptTokens || 0,
				completionTokens: usage?.completionTokens || 0,
				totalTokens: usage?.totalTokens || 0,
				estimatedCount: usage?.estimated ? 1 : 0,
				latencyMsSum: Date.now() - started
			}).catch(error => console.warn('ai usage write failed:', error?.message));
			return null;
		}
	}
};

export default aiInbound;
