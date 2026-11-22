import { sqliteTable, text, integer} from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';
export const role = sqliteTable('role', {
	roleId: integer('role_id').primaryKey({ autoIncrement: true }),
	name: text('name').notNull(),
	key: text('key').notNull(),
	description: text('description'),
	banEmail: text('ban_email').notNull().default(''),
	banEmailType: integer('ban_email_type').notNull().default(0),
	availDomain: text('avail_domain').default(''),
	sort: integer('sort'),
	isDefault: integer('is_default').default(0),
	createTime: text('create_time').default(sql`CURRENT_TIMESTAMP`).notNull(),
	userId: integer('user_id'),
	sendCount: integer('send_count'),
	sendType: text('send_type').default('count'),
	accountCount: integer('account_count'),
	// 主动交互每日次数：-1 禁止、0 不限、>0 上限；入站自动分析单独计数。
	aiDailyLimit: integer('ai_daily_limit').default(50).notNull(),
	aiInboundLimit: integer('ai_inbound_limit').default(200).notNull()
});
export default role
