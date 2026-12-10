import { eq, inArray, sql } from 'drizzle-orm';
import orm from '../../entity/orm';
import emailAi from '../../entity/email-ai';
import { aiStatusConst, AI_TRANSLATION_CACHE_VERSION } from '../../const/ai-const';
import { chunkForBind } from '../../lib/d1-limit';

const META_COLUMNS = `email_id, summary, category, priority, otp_code, magic_link,
	magic_link_cross_domain, phishing_risk, phishing_reason, status`;

function toMeta(row) {
	if (!row) {
		return null;
	}
	return {
		emailId: Number(row.email_id),
		summary: row.summary || '',
		category: row.category || '',
		priority: row.priority || 'normal',
		otpCode: row.otp_code || '',
		magicLink: row.magic_link || '',
		magicLinkCrossDomain: Number(row.magic_link_cross_domain || 0),
		phishingRisk: row.phishing_risk || 'safe',
		phishingReason: row.phishing_reason || '',
		status: Number(row.status || 0)
	};
}

const aiRepo = {
	// 先落占位行：前端可据此显示「分析中」，也方便失败后回溯。
	async insertPending(c, { emailId, userId, model = '' }) {
		await c.env.db.prepare(
			`INSERT INTO email_ai (email_id, user_id, model, status)
			 VALUES (?1, ?2, ?3, ?4)
			 ON CONFLICT(email_id) DO NOTHING`
		).bind(emailId, userId || 0, model, aiStatusConst.PENDING).run();
	},

	async insertSkipped(c, { emailId, userId, reason = '' }) {
		await c.env.db.prepare(
			`INSERT INTO email_ai (email_id, user_id, status, error)
			 VALUES (?1, ?2, ?3, ?4)
			 ON CONFLICT(email_id) DO UPDATE SET status = excluded.status, error = excluded.error, update_time = CURRENT_TIMESTAMP`
		).bind(emailId, userId || 0, aiStatusConst.SKIPPED, String(reason).slice(0, 200)).run();
	},

	async saveResult(c, emailId, values) {
		await orm(c).update(emailAi).set({
			summary: values.summary || '',
			category: values.category || '',
			priority: values.priority || 'normal',
			otpCode: values.otpCode || '',
			magicLink: values.magicLink || '',
			magicLinkCrossDomain: values.magicLinkCrossDomain ? 1 : 0,
			entities: JSON.stringify(values.entities || {}),
			phishingRisk: values.phishingRisk || 'safe',
			phishingReason: values.phishingReason || '',
			model: values.model || '',
			error: '',
			status: aiStatusConst.DONE,
			updateTime: sql`CURRENT_TIMESTAMP`
		}).where(eq(emailAi.emailId, emailId)).run();
	},

	async markStatus(c, emailId, status, error = '') {
		await orm(c).update(emailAi).set({
			status,
			error: String(error || '').slice(0, 200),
			updateTime: sql`CURRENT_TIMESTAMP`
		}).where(eq(emailAi.emailId, emailId)).run();
	},

	async saveDetailSummary(c, emailId, userId, summary) {
		const updated = await orm(c).update(emailAi).set({
			detailSummary: String(summary || '').slice(0, 20000),
			updateTime: sql`CURRENT_TIMESTAMP`
		}).where(eq(emailAi.emailId, emailId)).returning().get();
		if (updated) {
			return updated;
		}
		// 入站 AI 被跳过时可能没有占位行，补一行只存总结。
		await c.env.db.prepare(
			`INSERT INTO email_ai (email_id, user_id, detail_summary, status)
			 VALUES (?1, ?2, ?3, ?4)
			 ON CONFLICT(email_id) DO UPDATE SET detail_summary = excluded.detail_summary, update_time = CURRENT_TIMESTAMP`
		).bind(emailId, userId || 0, String(summary || '').slice(0, 20000), aiStatusConst.DONE).run();
	},

	async selectByEmailId(c, emailId, userId) {
		const { results } = await c.env.db.prepare(
			`SELECT ${META_COLUMNS} FROM email_ai WHERE email_id = ?1 AND user_id = ?2 LIMIT 1`
		).bind(emailId, userId).all();
		return toMeta(results?.[0]);
	},

	// 详情页缓存：单封总结与多语言译文。
	async getDetail(c, emailId, userId) {
		const row = await c.env.db.prepare(
			`SELECT detail_summary, translations FROM email_ai WHERE email_id = ?1 AND user_id = ?2 LIMIT 1`
		).bind(emailId, userId).first();
		let translations = {};
		try {
			translations = JSON.parse(row?.translations || '{}') || {};
		} catch {
			translations = {};
		}
		return {
			detailSummary: row?.detail_summary || '',
			translations
		};
	},

	async saveTranslation(c, emailId, userId, lang, items) {
		const { translations } = await this.getDetail(c, emailId, userId);
		const next = { ...translations, [lang]: { version: AI_TRANSLATION_CACHE_VERSION, items, updateTime: Date.now() } };

		// 只保留最近两种语言，避免单行体积无限增长。
		const entries = Object.entries(next)
			.sort((a, b) => Number(b[1]?.updateTime || 0) - Number(a[1]?.updateTime || 0))
			.slice(0, 2);
		const payload = JSON.stringify(Object.fromEntries(entries));

		const updated = await c.env.db.prepare(
			`UPDATE email_ai SET translations = ?1, update_time = CURRENT_TIMESTAMP
			 WHERE email_id = ?2 AND user_id = ?3`
		).bind(payload, emailId, userId).run();

		if (!updated?.meta?.changes) {
			await c.env.db.prepare(
				`INSERT INTO email_ai (email_id, user_id, translations, status)
				 VALUES (?1, ?2, ?3, ?4)
				 ON CONFLICT(email_id) DO UPDATE SET translations = excluded.translations, update_time = CURRENT_TIMESTAMP`
			).bind(emailId, userId, payload, aiStatusConst.DONE).run();
		}
	},

	// 列表一次最多 50 条，这里仍按 D1 绑定参数余量分片。
	// userId 必传：email_ai 只有 email_id/user_id，没有它就只能靠 email_id 全局匹配，
	// 那等于把别人邮件的摘要/验证码/魔法链接按 id 遍历出去（越权）。调用方没有 userId 时直接返回空。
	async selectMany(c, emailIds, userId) {
		const owner = Number(userId);
		const map = new Map();

		if (!Number.isInteger(owner) || owner <= 0) {
			return map;
		}

		const ids = [...new Set((emailIds || []).map(Number).filter(id => Number.isInteger(id) && id > 0))];
		if (ids.length === 0) {
			return map;
		}

		for (const chunk of chunkForBind(ids, 1, 1)) {
			// 第 1 个绑定参数固定是 user_id，邮件 id 从 ?2 开始，偏移量随分片长度变化。
			const placeholders = chunk.map((_, index) => `?${index + 2}`).join(',');
			const { results } = await c.env.db.prepare(
				`SELECT ${META_COLUMNS} FROM email_ai WHERE user_id = ?1 AND email_id IN (${placeholders})`
			).bind(owner, ...chunk).all();
			for (const row of results || []) {
				map.set(Number(row.email_id), toMeta(row));
			}
		}
		return map;
	},

	async removeByEmailIds(c, emailIds) {
		const ids = (emailIds || []).map(Number).filter(id => Number.isInteger(id) && id > 0);
		for (const chunk of chunkForBind(ids, 1)) {
			await orm(c).delete(emailAi).where(inArray(emailAi.emailId, chunk)).run();
		}
	},

	async removeByUserIds(c, userIds) {
		const ids = (userIds || []).map(Number).filter(id => Number.isInteger(id) && id > 0);
		for (const chunk of chunkForBind(ids, 1)) {
			await orm(c).delete(emailAi).where(inArray(emailAi.userId, chunk)).run();
		}
	},

	// 单条 UPSERT 记账；调用方用 waitUntil 挂起，不进入响应链路。
	async upsertUsage(c, row) {
		await c.env.db.prepare(
			`INSERT INTO ai_usage_daily (
				user_id, day, action, provider, model,
				request_count, success_count, fail_count, cache_hit_count,
				prompt_tokens, completion_tokens, total_tokens, estimated_count, latency_ms_sum
			) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)
			ON CONFLICT(user_id, day, action, provider, model) DO UPDATE SET
				request_count     = request_count     + excluded.request_count,
				success_count     = success_count     + excluded.success_count,
				fail_count        = fail_count        + excluded.fail_count,
				cache_hit_count   = cache_hit_count   + excluded.cache_hit_count,
				prompt_tokens     = prompt_tokens     + excluded.prompt_tokens,
				completion_tokens = completion_tokens + excluded.completion_tokens,
				total_tokens      = total_tokens      + excluded.total_tokens,
				estimated_count   = estimated_count   + excluded.estimated_count,
				latency_ms_sum    = latency_ms_sum    + excluded.latency_ms_sum,
				update_time       = CURRENT_TIMESTAMP`
		).bind(
			row.userId || 0,
			row.day,
			row.action,
			row.provider || 'workers_ai',
			row.model || '',
			row.requestCount || 0,
			row.successCount || 0,
			row.failCount || 0,
			row.cacheHitCount || 0,
			row.promptTokens || 0,
			row.completionTokens || 0,
			row.totalTokens || 0,
			row.estimatedCount || 0,
			row.latencyMsSum || 0
		).run();
	}
};

export default aiRepo;
