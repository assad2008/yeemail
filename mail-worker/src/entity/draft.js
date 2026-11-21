import { sqliteTable, integer, text } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';

export const draft = sqliteTable('draft', {
	draftId: integer('draft_id').primaryKey({ autoIncrement: true }),
	userId: integer('user_id').notNull(),
	clientId: text('client_id').default('').notNull(),
	accountId: integer('account_id').default(0).notNull(),
	receiveEmail: text('receive_email').default('[]').notNull(),
	ccEmail: text('cc_email').default('[]').notNull(),
	bccEmail: text('bcc_email').default('[]').notNull(),
	subject: text('subject').default('').notNull(),
	content: text('content').default('').notNull(),
	text: text('text').default('').notNull(),
	manyType: text('many_type').default('together').notNull(),
	sendType: text('send_type').default('').notNull(),
	replyEmailId: integer('reply_email_id').default(0).notNull(),
	attachments: text('attachments').default('[]').notNull(),
	createTime: text('create_time').default(sql`CURRENT_TIMESTAMP`).notNull(),
	updateTime: text('update_time').default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export default draft;
