import orm from '../entity/orm';
import mailRule from '../entity/mail-rule';
import { and, asc, count, eq, inArray, sql } from 'drizzle-orm';
import BizError from '../error/biz-error';
import { t } from '../i18n/i18n';
import ruleUtils from '../utils/rule-utils';
import emailService from './email-service';
import { emailConst, isDel } from '../const/entity-const';
import { chunkForBind } from '../lib/d1-limit';

const MAX_RULES = 50;

function parseJsonArray(value) {
	try {
		const parsed = JSON.parse(value || '[]');
		return Array.isArray(parsed) ? parsed : [];
	} catch (e) {
		return [];
	}
}

function toDto(row) {
	return {
		...row,
		conditions: parseJsonArray(row.conditions),
		actions: parseJsonArray(row.actions)
	};
}

const ruleService = {

	async list(c, params, userId) {
		const rows = await orm(c).select().from(mailRule)
			.where(eq(mailRule.userId, userId))
			.orderBy(asc(mailRule.sort), asc(mailRule.ruleId))
			.all();

		return rows.map(toDto);
	},

	async selectEnabled(c, userId) {
		const rows = await orm(c).select().from(mailRule)
			.where(and(
				eq(mailRule.userId, userId),
				eq(mailRule.enabled, 1)
			))
			.orderBy(asc(mailRule.sort), asc(mailRule.ruleId))
			.all();

		return rows.map(toDto);
	},

	async save(c, params, userId) {
		let rule;
		try {
			rule = ruleUtils.normalizeRule(params);
		} catch (e) {
			throw new BizError(t('ruleInvalid'));
		}

		const ruleId = Number(params.ruleId) || 0;

		if (!ruleId) {
			const { total } = await orm(c).select({ total: count() }).from(mailRule)
				.where(eq(mailRule.userId, userId))
				.get();
			if (total >= MAX_RULES) {
				throw new BizError(t('ruleLimit'));
			}
		}

		const values = {
			userId,
			name: rule.name || `${rule.conditions[0]?.field || 'rule'}`,
			enabled: rule.enabled,
			matchType: rule.matchType,
			conditions: JSON.stringify(rule.conditions),
			actions: JSON.stringify(rule.actions),
			stop: rule.stop,
			sort: rule.sort
		};

		if (ruleId) {
			const updated = await orm(c).update(mailRule).set({
				...values,
				updateTime: sql`CURRENT_TIMESTAMP`
			}).where(and(
				eq(mailRule.userId, userId),
				eq(mailRule.ruleId, ruleId)
			)).returning().get();

			if (!updated) {
				throw new BizError(t('notExistData'));
			}
			return toDto(updated);
		}

		const inserted = await orm(c).insert(mailRule).values(values).returning().get();
		return toDto(inserted);
	},

	async remove(c, params, userId) {
		const ruleIds = String(params.ruleIds || '')
			.split(',')
			.map(Number)
			.filter(id => Number.isInteger(id) && id > 0)
			.slice(0, 100);

		if (ruleIds.length === 0) {
			return;
		}

		// userId + ruleIds 同一条语句，按 100 上限分片删除。
		for (const chunk of chunkForBind(ruleIds, 1, 1)) {
			await orm(c).delete(mailRule).where(and(
				eq(mailRule.userId, userId),
				inArray(mailRule.ruleId, chunk)
			)).run();
		}
	},

	// AI 分类落库后二次执行：只跑含 aiCategory 条件的规则，且只允许归档/标已读。
	// 转发与软删除在 AI 规则里永不执行，避免模型误判导致邮件被转走或删掉。
	async applyAiCategoryRules(c, emailRow, category, parsedEmail) {
		try {
			if (!emailRow?.userId || !category) {
				return null;
			}

			const rules = await this.selectEnabled(c, emailRow.userId);
			const aiRules = rules.filter(rule => (rule.conditions || []).some(condition => condition.field === 'aiCategory'));
			if (aiRules.length === 0) {
				return null;
			}

			const source = parsedEmail || {
				from: { address: emailRow.sendEmail, name: emailRow.name },
				subject: emailRow.subject,
				text: emailRow.text || '',
				html: emailRow.content || ''
			};

			const context = {
				...ruleUtils.buildContext(source, {}),
				aiCategory: String(category).toLowerCase()
			};

			const result = ruleUtils.evaluateRules(aiRules, context);
			if (result.matchedRuleIds.length === 0) {
				return null;
			}

			if (result.forward.length > 0 || result.delete) {
				console.warn('AI rule forward/delete ignored:', emailRow.emailId);
			}

			const patch = {};
			if (result.archive) {
				patch.archived = 1;
			}
			if (result.markRead) {
				patch.unread = emailConst.unread.READ;
			}
			if (Object.keys(patch).length === 0) {
				return null;
			}

			return await emailService.applyRuleState(c, emailRow.emailId, patch);
		} catch (e) {
			console.error('AI 分类规则执行失败:', e);
			return null;
		}
	},

	// 收信时执行：返回更新后的 emailRow 和命中的动作；异常不影响收信。
	// options.excludeForward：禁止转发到的地址（代收邮件用来跳过回环到原外部邮箱）。
	async applyToIncoming(c, message, emailRow, parsedEmail, headersJson, options = {}) {
		try {
			const rules = await this.selectEnabled(c, emailRow.userId);
			if (rules.length === 0) {
				return null;
			}

			let headers = {};
			try {
				headers = JSON.parse(headersJson || '{}');
			} catch (e) {
				headers = {};
			}

			if (ruleUtils.isAutoSubmitted(headers)) {
				return null;
			}

			const context = ruleUtils.buildContext(parsedEmail, headers);
			const result = ruleUtils.evaluateRules(rules, context);
			if (result.matchedRuleIds.length === 0) {
				return null;
			}

			const excludeForward = new Set(
				(options.excludeForward || [])
					.map(item => String(item ?? '').trim().toLowerCase())
					.filter(Boolean)
			);
			const self = String(emailRow.toEmail || '').trim().toLowerCase();
			for (const address of result.forward) {
				const target = String(address ?? '').trim().toLowerCase();
				if (!target || target === self || excludeForward.has(target) || typeof message?.forward !== 'function') {
					continue;
				}
				try {
					await message.forward(address);
				} catch (e) {
					console.error(`规则转发失败 ${address}:`, e);
				}
			}

			const patch = {};
			if (result.delete) {
				patch.isDel = isDel.DELETE;
				patch.deleteTime = new Date().toISOString().slice(0, 19).replace('T', ' ');
			}
			if (result.markRead) {
				patch.unread = emailConst.unread.READ;
			}
			if (result.archive) {
				patch.archived = 1;
			}

			let updated = null;
			if (Object.keys(patch).length > 0) {
				updated = await emailService.applyRuleState(c, emailRow.emailId, patch);
			}

			return {
				result,
				emailRow: updated || emailRow
			};
		} catch (e) {
			console.error('规则执行失败:', e);
			return null;
		}
	}
};

export default ruleService;
