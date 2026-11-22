import aiParser from './ai-parser';
import { aiActionConst, aiSwitchConst } from '../../const/ai-const';
import aiQuota from './ai-quota';
import aiRepo from './ai-repo';
import emailService from '../email-service';

// Vectorize 索引维度必须与 embedding 模型一致（bge-m3 = 1024）。
const EMBEDDING_MODEL = '@cf/baai/bge-m3';
const VECTOR_DIM = 1024;
const TOP_K_DEFAULT = 8;

function vectorId(userId, emailId) {
	return `u${userId}-e${emailId}`;
}

function embeddingText(emailRow, summary = '') {
	const body = aiParser.stripTags(emailRow.content || '')
		.replace(/\s+/g, ' ')
		.slice(0, 1800);
	return [emailRow.subject || '', summary || '', body].filter(Boolean).join('\n').slice(0, 2600);
}

async function embed(env, text) {
	const result = await env.ai.run(EMBEDDING_MODEL, { text: [String(text || '').slice(0, 2600)] });
	const vector = result?.data?.[0];
	if (Array.isArray(vector)) {
		return vector;
	}
	if (Array.isArray(vector?.embedding)) {
		return vector.embedding;
	}
	return null;
}

const aiSemanticService = {
	EMBEDDING_MODEL,
	VECTOR_DIM,

	isEnabled(setting, env) {
		return Number(setting?.aiSemanticSwitch) === aiSwitchConst.OPEN
			&& Boolean(env?.VECTOR_INDEX && env?.ai && typeof env.ai.run === 'function');
	},

	// 入站 AI 成功后写入向量；任何失败都只记日志，不影响收信。
	async indexEmail(c, emailRow, summary) {
		try {
			// 调用方已确认开关，这里只校验绑定。
			if (!c.env?.VECTOR_INDEX || !c.env?.ai) {
				return false;
			}
			const text = embeddingText(emailRow, summary);
			if (!text) {
				return false;
			}
			const vector = await embed(c.env, text);
			if (!vector || vector.length !== VECTOR_DIM) {
				console.warn('semantic index skipped: invalid embedding length', vector?.length);
				return false;
			}
			await c.env.VECTOR_INDEX.upsert([{
				id: vectorId(emailRow.userId, emailRow.emailId),
				values: vector,
				namespace: `u${emailRow.userId}`,
				metadata: {
					emailId: Number(emailRow.emailId),
					userId: Number(emailRow.userId)
				}
			}]);
			return true;
		} catch (error) {
			console.warn('semantic index failed:', error?.message);
			return false;
		}
	},

	async search(c, { userId, query, topK = TOP_K_DEFAULT }) {
		if (!c.env?.VECTOR_INDEX || !c.env?.ai) {
			return { enabled: false, results: [] };
		}

		const started = Date.now();
		const vector = await embed(c.env, query);
		if (!vector || vector.length !== VECTOR_DIM) {
			return { enabled: true, results: [] };
		}

		const response = await c.env.VECTOR_INDEX.query(vector, {
			topK: Math.min(Math.max(Number(topK) || TOP_K_DEFAULT, 1), 20),
			namespace: `u${userId}`,
			returnMetadata: 'all'
		});

		const ids = [];
		for (const match of response?.matches || []) {
			const emailId = Number(match?.metadata?.emailId || String(match?.id || '').split('-e')[1]);
			if (Number.isInteger(emailId) && emailId > 0) {
				ids.push({ emailId, score: Number(match?.score || 0) });
			}
		}

		const rows = ids.length > 0
			? await emailService.selectOwnByIds(c, userId, ids.map(item => item.emailId))
			: [];

		const scoreMap = new Map(ids.map(item => [item.emailId, item.score]));
		const results = rows.map(row => ({
			emailId: row.emailId,
			subject: row.subject || '',
			name: row.name || '',
			sendEmail: row.sendEmail || '',
			createTime: row.createTime || '',
			threadKey: row.threadKey || '',
			score: scoreMap.get(row.emailId) || 0,
			ai: row.ai || null
		}));

		await aiRepo.upsertUsage(c, {
			userId,
			day: aiQuota.dayKey(),
			action: aiActionConst.SEARCH,
			provider: 'vectorize',
			model: EMBEDDING_MODEL,
			requestCount: 1,
			successCount: 1,
			latencyMsSum: Date.now() - started
		}).catch(error => console.warn('semantic usage write failed:', error?.message));

		return { enabled: true, results };
	}
};

export default aiSemanticService;
