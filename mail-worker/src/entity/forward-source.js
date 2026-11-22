import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';

// 转发式代收来源：每个来源在 account 表里对应一条 kind = 1 的记录（account_id），
// 专属收信地址同时保存在 account.email 与 receive_email，便于一键换地址时历史邮件不断链。
export const forwardSource = sqliteTable('forward_source', {
	sourceId: integer('source_id').primaryKey({ autoIncrement: true }),
	userId: integer('user_id').notNull(),
	accountId: integer('account_id').notNull(),
	provider: text('provider').notNull().default('custom'),
	displayName: text('display_name').notNull().default(''),
	sourceEmail: text('source_email').notNull().default(''),
	receiveEmail: text('receive_email').notNull(),
	color: text('color').notNull().default('#409EFF'),
	status: text('status').notNull().default('pending'),
	autoLabelId: integer('auto_label_id').notNull().default(0),
	replyAccountId: integer('reply_account_id').notNull().default(0),
	strictMatch: integer('strict_match').notNull().default(0),
	verifyEmailId: integer('verify_email_id').notNull().default(0),
	receivedCount: integer('received_count').notNull().default(0),
	lastReceivedAt: text('last_received_at').default(''),
	sort: integer('sort').notNull().default(0),
	isDel: integer('is_del').notNull().default(0),
	createTime: text('create_time').default(sql`CURRENT_TIMESTAMP`).notNull(),
	updateTime: text('update_time').default(sql`CURRENT_TIMESTAMP`).notNull()
});

export default forwardSource
