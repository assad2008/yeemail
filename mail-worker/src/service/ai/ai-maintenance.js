// 小时级维护：清理卡住的 AI 占位行与过期数据，避免 D1 只增不减。
const aiMaintenance = {
	async run(c) {
		const result = {};

		try {
			const rows = await c.env.db.prepare(`
				UPDATE email_ai
				SET status = 2, error = 'timeout', update_time = CURRENT_TIMESTAMP
				WHERE status = 0 AND update_time < datetime('now', '-15 minutes')
				RETURNING email_id
			`).all();
			result.pending = (rows.results || []).length;
		} catch (e) {
			console.warn('ai maintenance pending failed:', e.message);
		}

		try {
			const rows = await c.env.db.prepare(`
				DELETE FROM ai_digest
				WHERE day < date('now', '-30 days')
				RETURNING user_id
			`).all();
			result.digest = (rows.results || []).length;
		} catch (e) {
			console.warn('ai maintenance digest failed:', e.message);
		}

		try {
			const rows = await c.env.db.prepare(`
				DELETE FROM ai_api_key
				WHERE enabled = 0 AND update_time < datetime('now', '-90 days')
				RETURNING key_id
			`).all();
			result.keys = (rows.results || []).length;
		} catch (e) {
			console.warn('ai maintenance keys failed:', e.message);
		}

		if (result.pending || result.digest || result.keys) {
			console.log('ai maintenance:', JSON.stringify(result));
		}
		return result;
	}
};

export default aiMaintenance;
