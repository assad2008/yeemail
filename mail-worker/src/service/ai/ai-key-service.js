import BizError from '../../error/biz-error';
import { t } from '../../i18n/i18n';

const KEY_PREFIX = 'cmk_';
const KEY_BYTES = 24;

function toHex(buffer) {
	return [...new Uint8Array(buffer)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

export function generatePlaintext() {
	const bytes = crypto.getRandomValues(new Uint8Array(KEY_BYTES));
	return KEY_PREFIX + toHex(bytes);
}

export async function hashKey(plaintext) {
	const data = new TextEncoder().encode(String(plaintext || ''));
	const digest = await crypto.subtle.digest('SHA-256', data);
	return toHex(digest);
}

export function extractKey(headers) {
	const direct = headers?.['x-api-key'];
	if (direct) {
		return String(direct).trim();
	}
	const authorization = headers?.authorization || headers?.Authorization || '';
	const match = String(authorization).match(/^Bearer\s+(.+)$/i);
	return match ? match[1].trim() : '';
}

const aiKeyService = {
	KEY_PREFIX,

	async create(c, userId, { name = '', scopes = 'mail:read' } = {}) {
		const plaintext = generatePlaintext();
		const keyHash = await hashKey(plaintext);
		const prefix = plaintext.slice(0, KEY_PREFIX.length + 8);
		const row = await c.env.db.prepare(`
			INSERT INTO ai_api_key (user_id, name, key_prefix, key_hash, scopes, enabled)
			VALUES (?1, ?2, ?3, ?4, ?5, 1)
			RETURNING key_id, name, key_prefix, scopes, enabled, create_time
		`).bind(
			userId,
			String(name || '').trim().slice(0, 40) || 'MCP Key',
			prefix,
			keyHash,
			String(scopes || 'mail:read').slice(0, 100)
		).first();

		return {
			keyId: row.key_id,
			name: row.name,
			prefix: row.key_prefix,
			scopes: row.scopes,
			createTime: row.create_time,
			// 明文只在这里返回一次，库里只有哈希。
			key: plaintext
		};
	},

	async list(c, userId) {
		const { results } = await c.env.db.prepare(`
			SELECT key_id, name, key_prefix, scopes, enabled, last_used_time, create_time
			FROM ai_api_key
			WHERE user_id = ?1
			ORDER BY key_id DESC
		`).bind(userId).all();

		return (results || []).map(row => ({
			keyId: row.key_id,
			name: row.name,
			prefix: row.key_prefix,
			scopes: row.scopes,
			enabled: Number(row.enabled || 0),
			lastUsedTime: row.last_used_time || '',
			createTime: row.create_time || ''
		}));
	},

	async revoke(c, userId, keyId) {
		const id = Number(keyId);
		if (!Number.isInteger(id) || id <= 0) {
			throw new BizError(t('notExistData'), 400);
		}
		const row = await c.env.db.prepare(
			`UPDATE ai_api_key SET enabled = 0, update_time = CURRENT_TIMESTAMP
			 WHERE key_id = ?1 AND user_id = ?2 RETURNING key_id`
		).bind(id, userId).first();
		if (!row) {
			throw new BizError(t('notExistData'), 404);
		}
		return true;
	},

	// MCP 等外部入口用：只认 Scoped Key，不走 JWT。
	async authenticate(c) {
		const token = extractKey(c.req.header());
		if (!token || !token.startsWith(KEY_PREFIX)) {
			return null;
		}
		const keyHash = await hashKey(token);
		const row = await c.env.db.prepare(`
			SELECT key_id, user_id, scopes
			FROM ai_api_key
			WHERE key_hash = ?1 AND enabled = 1
			LIMIT 1
		`).bind(keyHash).first();

		if (!row) {
			return null;
		}

		// 记录最近使用时间；失败不影响鉴权。
		await c.env.db.prepare(
			`UPDATE ai_api_key SET last_used_time = CURRENT_TIMESTAMP WHERE key_id = ?1`
		).bind(row.key_id).run().catch(() => {});

		return {
			keyId: Number(row.key_id),
			userId: Number(row.user_id),
			scopes: String(row.scopes || '')
		};
	}
};

export default aiKeyService;
