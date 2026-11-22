import { getTableColumns, sql } from 'drizzle-orm';
import email from '../entity/email';

export const EMAIL_LIST_TEXT_LEN = 300;

/** 去掉换行/回车/制表符，并压缩连续空格、标签间空白 */
function sqlStripWhitespace(column) {
	return sql`trim(replace(replace(replace(replace(replace(replace(
		coalesce(${column}, ''),
		char(13), ''),
		char(10), ''),
		char(9), ' '),
		'  ', ' '),
		'  ', ' '),
		'> <', '><'))`;
}

/** 完整查询：详情接口用，含 headers；不返回内部 raw_key */
export const emailDetailColumns = Object.fromEntries(
	Object.entries(getTableColumns(email)).filter(([key]) => key !== 'rawKey')
);

/** 列表完整查询：除 headers/raw_key 外的全部字段，避免列表响应携带大字段和内部 key */
export const emailListColumns = Object.fromEntries(
	Object.entries(emailDetailColumns).filter(([key]) => key !== 'headers')
);

/** 摘要查询：列表 + 详情头部；有 text 则不读 content，没有才查 content（去空白），响应里不返回 content */
export const emailBriefColumns = {
	emailId: email.emailId,
	sendEmail: email.sendEmail,
	name: email.name,
	subject: email.subject,
	code: email.code,
	recipient: email.recipient,
	cc: email.cc,
	toEmail: email.toEmail,
	// accountId 用于前端在「全部收取」下映射代收来源徽章，无需额外 JOIN。
	accountId: email.accountId,
	type: email.type,
	status: email.status,
	message: email.message,
	unread: email.unread,
	replyTo: email.replyTo,
	threadKey: email.threadKey,
	createTime: email.createTime,
	isDel: email.isDel,
	archived: email.archived,
	content: sql`CASE WHEN trim(coalesce(${email.text}, '')) != '' THEN NULL ELSE ${sqlStripWhitespace(email.content)} END`.as('content'),
	text: sql`substr(coalesce(${email.text}, ''), 1, ${EMAIL_LIST_TEXT_LEN})`.as('text'),
};
