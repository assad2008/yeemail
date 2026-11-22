import { and, eq, inArray } from 'drizzle-orm';
import orm from '../entity/orm';
import email from '../entity/email';

// 批量操作一次最多影响 95 封：1 个 userId + 95 个 id 仍在 D1 的 100 绑定参数上限内。
const MAX_IDS = 95;
const MAX_THREAD_KEYS = 95;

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
	return [...new Set(keys)].slice(0, MAX_THREAD_KEYS);
}

// 把「邮件 id 列表」和「会话 key 列表」解析成当前用户拥有的邮件 id。
// 会话模式下列表行只带 threadKey，批量已读/删除/归档/打标签都靠它展开到整条会话。
async function resolveEmailIds(c, userId, params = {}) {
	const ids = normalizeIds(params.emailIds);
	const threadKeys = normalizeThreadKeys(params.threadKeys);
	if (ids.length === 0 && threadKeys.length === 0) {
		return [];
	}

	// 两类条件分成两条 SQL 查：拼成一条会变成 ids + threadKeys + 1 个绑定参数，容易越过 100。
	const rows = [];

	if (ids.length > 0) {
		rows.push(...await orm(c)
			.select({ emailId: email.emailId })
			.from(email)
			.where(and(eq(email.userId, userId), inArray(email.emailId, ids)))
			.all());
	}

	if (threadKeys.length > 0) {
		rows.push(...await orm(c)
			.select({ emailId: email.emailId })
			.from(email)
			.where(and(eq(email.userId, userId), inArray(email.threadKey, threadKeys)))
			.all());
	}

	const unique = [...new Set(rows.map(row => row.emailId))];
	return unique.slice(0, MAX_IDS);
}

export default { normalizeIds, normalizeThreadKeys, resolveEmailIds, MAX_IDS };
