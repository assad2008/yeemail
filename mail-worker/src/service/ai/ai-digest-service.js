import settingService from '../setting-service';
import aiProvider from './ai-provider';
import aiPrompt from './ai-prompt';
import aiParser from './ai-parser';
import aiQuota from './ai-quota';
import aiRepo from './ai-repo';
import { aiActionConst, aiSwitchConst } from '../../const/ai-const';

const USER_BATCH = 200;
const MAX_EMAILS = 40;

function dayKey(date = new Date()) {
	return date.toISOString().slice(0, 10);
}

function windowStart(hours = 24) {
	return new Date(Date.now() - hours * 60 * 60 * 1000).toISOString().slice(0, 19).replace('T', ' ');
}

const aiDigestService = {
	// 小时级 cron 调用：只在整个 UTC 小时匹配设置在跑，每用户每天最多一次（KV 去重）。
	async runHourly(c) {
		let setting;
		try {
			setting = await settingService.query(c);
		} catch (error) {
			console.warn('ai digest skipped: setting unavailable', error?.message);
			return 0;
		}

		if (Number(setting.aiDigestSwitch) !== aiSwitchConst.OPEN) {
			return 0;
		}
		if (!aiProvider.isConfigured(setting, c.env)) {
			return 0;
		}

		const hour = Number(setting.aiDigestHour);
		if (!Number.isFinite(hour) || new Date().getUTCHours() !== hour) {
			return 0;
		}

		const day = dayKey();
		const since = windowStart(24);
		const { results } = await c.env.db.prepare(`
			SELECT DISTINCT user_id
			FROM email
			WHERE type = 0 AND is_del = 0 AND user_id > 0 AND create_time >= ?1
			ORDER BY user_id
			LIMIT ?2
		`).bind(since, USER_BATCH).all();

		let generated = 0;
		for (const row of results || []) {
			const userId = Number(row.user_id);
			try {
				const ok = await this.generateForUser(c, userId, day, since, setting);
				if (ok) {
					generated += 1;
				}
			} catch (error) {
				// 单用户失败不影响其他人。
				console.warn(`ai digest failed for user ${userId}:`, error?.message);
			}
		}

		return generated;
	},

	async generateForUser(c, userId, day, since, setting) {
		const dedupeKey = `ai-digest:${userId}:${day}`;
		const existed = await c.env.kv.get(dedupeKey);
		if (existed) {
			return false;
		}

		const { results } = await c.env.db.prepare(`
			SELECT e.email_id, e.subject, e.name, e.send_email, e.create_time,
			       a.summary, a.category
			FROM email AS e
			LEFT JOIN email_ai AS a ON a.email_id = e.email_id
			WHERE e.user_id = ?1 AND e.type = 0 AND e.is_del = 0 AND e.create_time >= ?2
			ORDER BY e.email_id DESC
			LIMIT ?3
		`).bind(userId, since, MAX_EMAILS).all();

		if (!results || results.length === 0) {
			return false;
		}

		const items = results.map(row => ({
			subject: row.subject || '',
			name: row.name || '',
			sendEmail: row.send_email || '',
			summary: row.summary || '',
			category: row.category || ''
		}));

		const started = Date.now();
		const result = await aiProvider.chatJson(c, {
			tier: 'smart',
			messages: aiPrompt.buildDigestMessages({ items }),
			maxTokens: 420,
			temperature: 0.3
		});

		const content = aiParser.sanitizeDigest(result.text);
		if (!content) {
			throw new Error('ai_empty_digest');
		}

		await c.env.db.prepare(`
			INSERT INTO ai_digest (user_id, day, content, email_count, status)
			VALUES (?1, ?2, ?3, ?4, 1)
			ON CONFLICT(user_id, day) DO UPDATE SET
				content = excluded.content,
				email_count = excluded.email_count,
				status = 1,
				update_time = CURRENT_TIMESTAMP
		`).bind(userId, day, content, results.length).run();

		await c.env.kv.put(dedupeKey, '1', { expirationTtl: 48 * 60 * 60 });

		await aiRepo.upsertUsage(c, {
			userId,
			day: aiQuota.dayKey(),
			action: aiActionConst.DIGEST,
			provider: result.provider,
			model: result.model,
			requestCount: 1,
			successCount: 1,
			promptTokens: result.usage.promptTokens,
			completionTokens: result.usage.completionTokens,
			totalTokens: result.usage.totalTokens,
			estimatedCount: result.usage.estimated ? 1 : 0,
			latencyMsSum: result.latencyMs
		}).catch(error => console.warn('ai digest usage write failed:', error?.message));

		await this.pushTelegram(c, setting, content).catch(error => {
			console.warn('ai digest telegram failed:', error?.message);
		});

		console.log(`ai digest generated user=${userId} emails=${results.length} ms=${Date.now() - started}`);
		return true;
	},

	// 复用全局 Telegram 配置；没配置就只入库，不报错。
	async pushTelegram(c, setting, content) {
		if (Number(setting.tgBotStatus) !== 0 || !setting.tgBotToken || !setting.tgChatId) {
			return;
		}

		const chatIds = String(setting.tgChatId).split(',').map(item => item.trim()).filter(Boolean);
		await Promise.all(chatIds.map(async chatId => {
			try {
				const resp = await fetch(`https://api.telegram.org/bot${setting.tgBotToken}/sendMessage`, {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({
						chat_id: chatId,
						text: `📬 每日 AI 简报\n\n${content}`
					})
				});
				if (!resp.ok) {
					console.error(`AI 简报 Telegram 推送失败 status: ${resp.status} response: ${await resp.text()}`);
				}
			} catch (error) {
				console.error('AI 简报 Telegram 推送失败:', error?.message);
			}
		}));
	},

	async latest(c, userId) {
		const day = dayKey();
		const row = await c.env.db.prepare(
			`SELECT day, content, email_count, update_time FROM ai_digest WHERE user_id = ?1 AND day = ?2 LIMIT 1`
		).bind(userId, day).first();
		return row
			? {
				day: row.day,
				content: row.content || '',
				emailCount: Number(row.email_count || 0),
				updateTime: row.update_time || ''
			}
			: null;
	}
};

export default aiDigestService;
