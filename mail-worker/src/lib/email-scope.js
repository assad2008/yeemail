import { and, eq, inArray, or } from 'drizzle-orm';
import orm from '../entity/orm';
import email from '../entity/email';

// 批量操作一次最多影响 500 封，避免单次 SQL 变量过多。
const MAX_IDS = 500;

function normalizeIds(value) {
	const list = Array.isArray(value) ? value : String(value ?? '').split(',');
	const ids = list
		.map(item => Number(item))
		.filter(item => Number.isInteger(item) && item > 0);
	return [...new Set(ids)].slice(0, MAX_IDS);
}

// 会话操作：threadKey 来自列表行；空字符串会匹配到大量历史行，必须排除。
function normalizeThreadKeys(value) {
	const list = Array.isArray(value) ? value : String(value ?? '').split(',');
	const keys = list
		.map(item => String(item ?? '').trim())
		.filter(key => key && key.length <= 255);
	return [...new Set(keys)].slice(0, 50);
}

// 把「邮件 id 列表」和「会话 key 列表」解析成当前用户拥有的邮件 id。
// 会话模式下列表行只带 threadKey，批量已读/删除/归档/打标签都靠它展开到整条会话。
async function resolveEmailIds(c, userId, params = {}) {
	const ids = normalizeIds(params.emailIds);
	const threadKeys = normalizeThreadKeys(params.threadKeys);
	if (ids.length === 0 && threadKeys.length === 0) {
		return [];
	}

	let scope;
	if (ids.length > 0 && threadKeys.length > 0) {
		scope = or(inArray(email.emailId, ids), inArray(email.threadKey, threadKeys));
	} else if (ids.length > 0) {
		scope = inArray(email.emailId, ids);
	} else {
		scope = inArray(email.threadKey, threadKeys);
	}

	const rows = await orm(c)
		.select({ emailId: email.emailId })
		.from(email)
		.where(and(eq(email.userId, userId), scope))
		.all();

	return rows.map(row => row.emailId).slice(0, MAX_IDS);
}

export default { normalizeIds, normalizeThreadKeys, resolveEmailIds, MAX_IDS };
