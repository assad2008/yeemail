import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';

// 单行原子配额：active_count 控制主动交互，inbound_count 控制入站自动分析。
// user_id = 0 是系统级（全站）那一行。
export const aiQuotaDaily = sqliteTable('ai_quota_daily', {
	userId: integer('user_id').notNull(),
	day: text('day').notNull(),
	activeCount: integer('active_count').notNull().default(0),
	inboundCount: integer('inbound_count').notNull().default(0),
	updateTime: text('update_time').default(sql`CURRENT_TIMESTAMP`).notNull()
});

// 多维 Token / 耗时日聚合；唯一键在 init 里以索引形式创建，写入走原生 UPSERT。
export const aiUsageDaily = sqliteTable('ai_usage_daily', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	userId: integer('user_id').notNull().default(0),
	day: text('day').notNull(),
	action: text('action').notNull(),
	provider: text('provider').notNull().default('workers_ai'),
	model: text('model').notNull().default(''),
	requestCount: integer('request_count').notNull().default(0),
	successCount: integer('success_count').notNull().default(0),
	failCount: integer('fail_count').notNull().default(0),
	cacheHitCount: integer('cache_hit_count').notNull().default(0),
	promptTokens: integer('prompt_tokens').notNull().default(0),
	completionTokens: integer('completion_tokens').notNull().default(0),
	totalTokens: integer('total_tokens').notNull().default(0),
	estimatedCount: integer('estimated_count').notNull().default(0),
	latencyMsSum: integer('latency_ms_sum').notNull().default(0),
	updateTime: text('update_time').default(sql`CURRENT_TIMESTAMP`).notNull()
});
