import { describe, expect, it, beforeAll } from 'vitest';
import { env } from 'cloudflare:test';
import { eq } from 'drizzle-orm';
import { dbInit } from '../src/init/init.js';
import orm from '../src/entity/orm.js';
import account from '../src/entity/account.js';
import user from '../src/entity/user.js';
import accountService from '../src/service/account-service.js';

// 「我的邮箱」置顶排序的集成测试：真实 D1（miniflare）+ 真实分页查询。
// 覆盖：默认顺序、置顶到最前、刷新/分页后顺序稳定、多次置顶叠加、主邮箱可重新置顶、越权与代收通道拒绝。

function makeContext() {
	const store = new Map();
	return {
		env,
		req: { header: name => (name === 'x-init-secret' ? env.jwt_secret : '') },
		set: (key, value) => store.set(key, value),
		get: key => store.get(key),
		text: value => value,
		json: value => value
	};
}

const c = () => makeContext();
const db = () => orm({ env });

let userId = 0;
let otherUserId = 0;
let mainId = 0;
let otherUserAccountId = 0;
const extraIds = [];

beforeAll(async () => {
	await dbInit.init(c());

	const userRow = await db().insert(user).values({
		email: 'pin-order@example.com',
		password: 'test-hash',
		salt: 'test-salt'
	}).returning().get();
	userId = userRow.userId;

	const mainRow = await db().insert(account).values({
		email: 'pin-order@example.com',
		userId,
		name: 'pin-order'
	}).returning().get();
	mainId = mainRow.accountId;

	for (const name of ['alpha', 'beta', 'gamma']) {
		const row = await db().insert(account).values({
			email: `${name}-pin-order@example.com`,
			userId,
			name
		}).returning().get();
		extraIds.push(row.accountId);
	}

	const otherUserRow = await db().insert(user).values({
		email: 'pin-order-other@example.com',
		password: 'test-hash',
		salt: 'test-salt'
	}).returning().get();
	otherUserId = otherUserRow.userId;

	const otherAccountRow = await db().insert(account).values({
		email: 'pin-order-other@example.com',
		userId: otherUserId,
		name: 'other'
	}).returning().get();
	otherUserAccountId = otherAccountRow.accountId;
});

// 用真实分页接口把全部邮箱取出来，顺带校验游标不会漏项或重复。
async function listAll(size = 2) {
	const list = [];
	let cursor = 0;
	let lastSort;
	for (let page = 0; page < 10; page++) {
		const rows = await accountService.list(c(), { accountId: cursor, size, lastSort }, userId);
		list.push(...rows);
		if (rows.length < size) break;
		cursor = rows.at(-1).accountId;
		lastSort = rows.at(-1).sort;
	}
	return list;
}

describe('account pin ordering', () => {
	it('keeps creation order before anything is pinned', async () => {
		const list = await listAll();
		expect(list.map(item => item.accountId)).toEqual([mainId, ...extraIds]);
	});

	it('puts the pinned mailbox at the very top', async () => {
		await accountService.setAsTop(c(), { accountId: extraIds[2] }, userId);

		const list = await listAll();
		expect(list[0].accountId).toBe(extraIds[2]);
		expect(list.map(item => item.accountId)).toEqual([extraIds[2], mainId, extraIds[0], extraIds[1]]);
	});

	it('keeps the pinned order across reloads and pages', async () => {
		const list = await listAll(1);
		expect(list.map(item => item.accountId)).toEqual([extraIds[2], mainId, extraIds[0], extraIds[1]]);
	});

	it('stacks the newest pin above the previous one', async () => {
		const sort = await accountService.setAsTop(c(), { accountId: extraIds[1] }, userId);

		const list = await listAll();
		expect(list.map(item => item.accountId)).toEqual([extraIds[1], extraIds[2], mainId, extraIds[0]]);
		expect(list[0].sort).toBe(sort);
	});

	it('lets the primary mailbox be pinned back to the top', async () => {
		await accountService.setAsTop(c(), { accountId: mainId }, userId);

		const list = await listAll();
		expect(list.map(item => item.accountId)).toEqual([mainId, extraIds[1], extraIds[2], extraIds[0]]);
	});

	it('refuses to pin a mailbox that belongs to another user', async () => {
		await expect(
			accountService.setAsTop(c(), { accountId: otherUserAccountId }, userId)
		).rejects.toThrow();

		const foreign = await db().select().from(account)
			.where(eq(account.accountId, otherUserAccountId)).get();
		expect(foreign.userId).toBe(otherUserId);
		expect(foreign.sort).toBe(0);
	});

	it('refuses to pin a forward (kind = 1) account', async () => {
		const forwardRow = await db().insert(account).values({
			email: 'in-gmail-pin-order@example.com',
			userId,
			name: 'forward',
			kind: 1
		}).returning().get();

		await expect(
			accountService.setAsTop(c(), { accountId: forwardRow.accountId }, userId)
		).rejects.toThrow();

		const row = await db().select().from(account)
			.where(eq(account.accountId, forwardRow.accountId)).get();
		expect(row.sort).toBe(0);
	});
});
