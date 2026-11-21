import { sqliteTable, integer, text } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';

export const outbox = sqliteTable('outbox', {
	outboxId: integer('outbox_id').primaryKey({ autoIncrement: true }),
	userId: integer('user_id').notNull(),
	accountId: integer('account_id').default(0).notNull(),
	status: text('status').default('pending').notNull(),
	subject: text('subject').default('').notNull(),
	recipient: text('recipient').default('[]').notNull(),
	scheduledAt: text('scheduled_at').notNull(),
	nextAttemptAt: text('next_attempt_at').notNull(),
	attempts: integer('attempts').default(0).notNull(),
	maxAttempts: integer('max_attempts').default(3).notNull(),
	payload: text('payload').default('{}').notNull(),
	result: text('result').default('').notNull(),
	lastError: text('last_error').default('').notNull(),
	createTime: text('create_time').default(sql`CURRENT_TIMESTAMP`).notNull(),
	updateTime: text('update_time').default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export default outbox;
