import { sqliteTable, text, integer} from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';
export const account = sqliteTable('account', {
	accountId: integer('account_id').primaryKey({ autoIncrement: true }),
	email: text('email').notNull(),
	name: text('name').notNull().default(''),
	status: integer('status').default(0).notNull(),
	latestEmailTime: text('latest_email_time'),
	createTime: text('create_time').default(sql`CURRENT_TIMESTAMP`),
	userId: integer('user_id').notNull(),
	allReceive: integer('all_receive').default(0).notNull(),
	sort: integer('sort').default(0).notNull(),
	signature: text('signature').default('').notNull(),
	isDel: integer('is_del').default(0).notNull(),
	// 0 = 普通邮箱账号（可收发）；1 = 转发代收通道（仅代收，不可作为发件人）
	kind: integer('kind').default(0).notNull(),
});
export default account
