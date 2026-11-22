import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';

// 每封邮件一行 AI 结果与缓存；email_id 与 email 表 1:1。
export const emailAi = sqliteTable('email_ai', {
	emailId: integer('email_id').primaryKey(),
	userId: integer('user_id').notNull().default(0),
	summary: text('summary').notNull().default(''),
	detailSummary: text('detail_summary').notNull().default(''),
	category: text('category').notNull().default(''),
	priority: text('priority').notNull().default('normal'),
	otpCode: text('otp_code').notNull().default(''),
	magicLink: text('magic_link').notNull().default(''),
	magicLinkCrossDomain: integer('magic_link_cross_domain').notNull().default(0),
	entities: text('entities').notNull().default('{}'),
	phishingRisk: text('phishing_risk').notNull().default('safe'),
	phishingReason: text('phishing_reason').notNull().default(''),
	translations: text('translations').notNull().default('{}'),
	actionItems: text('action_items').notNull().default('[]'),
	model: text('model').notNull().default(''),
	status: integer('status').notNull().default(0),
	error: text('error').notNull().default(''),
	createTime: text('create_time').default(sql`CURRENT_TIMESTAMP`).notNull(),
	updateTime: text('update_time').default(sql`CURRENT_TIMESTAMP`).notNull()
});

export default emailAi;
