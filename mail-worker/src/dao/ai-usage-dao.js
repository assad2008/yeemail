// AI 用量聚合查询：全部命中 idx_ai_usage_daily_day，不扫 email 大表。
const aiUsageDao = {
	overview(c, { startDay, today }) {
		return c.env.db.prepare(`
			SELECT
				COALESCE(SUM(total_tokens), 0) AS totalTokens,
				COALESCE(SUM(prompt_tokens), 0) AS promptTokens,
				COALESCE(SUM(completion_tokens), 0) AS completionTokens,
				COALESCE(SUM(request_count), 0) AS requestCount,
				COALESCE(SUM(success_count), 0) AS successCount,
				COALESCE(SUM(fail_count), 0) AS failCount,
				COALESCE(SUM(cache_hit_count), 0) AS cacheHitCount,
				COALESCE(SUM(estimated_count), 0) AS estimatedCount,
				COALESCE(SUM(latency_ms_sum), 0) AS latencyMsSum,
				COALESCE(SUM(CASE WHEN day = ?2 THEN total_tokens ELSE 0 END), 0) AS todayTokens,
				COALESCE(SUM(CASE WHEN day = ?2 THEN request_count ELSE 0 END), 0) AS todayRequests,
				COALESCE(SUM(CASE WHEN day = ?2 THEN cache_hit_count ELSE 0 END), 0) AS todayCacheHits
			FROM ai_usage_daily
			WHERE day >= ?1
		`).bind(startDay, today).first();
	},

	dailyTrend(c, { startDay }) {
		return c.env.db.prepare(`
			SELECT
				day,
				COALESCE(SUM(prompt_tokens), 0) AS promptTokens,
				COALESCE(SUM(completion_tokens), 0) AS completionTokens,
				COALESCE(SUM(total_tokens), 0) AS totalTokens,
				COALESCE(SUM(request_count), 0) AS requestCount,
				COALESCE(SUM(cache_hit_count), 0) AS cacheHitCount
			FROM ai_usage_daily
			WHERE day >= ?1
			GROUP BY day
			ORDER BY day ASC
		`).bind(startDay).all();
	},

	byAction(c, { startDay }) {
		return c.env.db.prepare(`
			SELECT
				action,
				COALESCE(SUM(total_tokens), 0) AS totalTokens,
				COALESCE(SUM(request_count), 0) AS requestCount
			FROM ai_usage_daily
			WHERE day >= ?1
			GROUP BY action
			ORDER BY totalTokens DESC
		`).bind(startDay).all();
	},

	byModel(c, { startDay }) {
		return c.env.db.prepare(`
			SELECT
				provider,
				model,
				COALESCE(SUM(prompt_tokens), 0) AS promptTokens,
				COALESCE(SUM(completion_tokens), 0) AS completionTokens,
				COALESCE(SUM(total_tokens), 0) AS totalTokens,
				COALESCE(SUM(request_count), 0) AS requestCount,
				COALESCE(SUM(latency_ms_sum), 0) AS latencyMsSum
			FROM ai_usage_daily
			WHERE day >= ?1
			GROUP BY provider, model
			ORDER BY totalTokens DESC
			LIMIT 12
		`).bind(startDay).all();
	},

	topUsers(c, { startDay }) {
		return c.env.db.prepare(`
			SELECT
				a.user_id AS userId,
				u.email AS email,
				COALESCE(SUM(a.total_tokens), 0) AS totalTokens,
				COALESCE(SUM(a.request_count), 0) AS requestCount
			FROM ai_usage_daily AS a
			LEFT JOIN user AS u ON u.user_id = a.user_id
			WHERE a.day >= ?1 AND a.user_id > 0
			GROUP BY a.user_id
			ORDER BY totalTokens DESC
			LIMIT 10
		`).bind(startDay).all();
	}
};

export default aiUsageDao;
