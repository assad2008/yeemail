import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { env } from 'cloudflare:test';
import { eq } from 'drizzle-orm';
import { dbInit } from '../src/init/init.js';
import orm from '../src/entity/orm.js';
import account from '../src/entity/account.js';
import user from '../src/entity/user.js';
import forwardSource from '../src/entity/forward-source.js';
import userService from '../src/service/user-service.js';
import { accountConst, isDel } from '../src/const/entity-const.js';

const context = {
	env,
	req: { header: name => name === 'x-init-secret' ? env.jwt_secret : '' },
	set() {},
	text: value => value
};
const db = () => orm(context);
let ownerId;
let primary;
let secondary;
let forwarded;
let other;

async function createUser(email) {
	const row = await db().insert(user).values({ email, password: 'test-hash', salt: 'test-salt' }).returning().get();
	return db().insert(account).values({ email, userId: row.userId }).returning().get();
}

beforeAll(async () => {
	await dbInit.init(context);
	await dbInit.v5_1DB(context);
	primary = await createUser('default-inbox@example.com');
	other = await createUser('other-default-inbox@example.com');
	ownerId = primary.userId;
	secondary = await db().insert(account).values({ email: 'secondary-inbox@example.com', userId: ownerId }).returning().get();
	forwarded = await db().insert(account).values({
		email: 'in-forward-default@example.com',
		userId: ownerId,
		kind: accountConst.kind.FORWARD
	}).returning().get();
	await db().insert(forwardSource).values({
		userId: ownerId,
		accountId: forwarded.accountId,
		receiveEmail: forwarded.email
	}).run();
});

beforeEach(async () => {
	await userService.setDefaultInbox(context, { accountId: 0 }, ownerId);
});

describe('default inbox', () => {
	it('retains the primary mailbox as the user identity and loads a saved inbox on sign-in', async () => {
		expect((await userService.loginUserInfo(context, ownerId)).defaultInboxAccount).toBeNull();
		await userService.setDefaultInbox(context, { accountId: secondary.accountId }, ownerId);
		const profile = await userService.loginUserInfo(context, ownerId);
		expect(profile.account.accountId).toBe(primary.accountId);
		expect(profile.defaultInboxAccount.accountId).toBe(secondary.accountId);
		await userService.setDefaultInbox(context, { accountId: 0 }, ownerId);
		expect((await userService.loginUserInfo(context, ownerId)).defaultInboxAccount).toBeNull();
	});

	it('only accepts a valid inbox owned by the signed-in user', async () => {
		await userService.setDefaultInbox(context, { accountId: secondary.accountId }, ownerId);
		for (const accountId of [other.accountId, -1, null]) {
			await expect(userService.setDefaultInbox(context, { accountId }, ownerId)).rejects.toThrow();
		}
		expect((await userService.loginUserInfo(context, ownerId)).defaultInboxAccount.accountId).toBe(secondary.accountId);
		expect((await userService.loginUserInfo(context, other.userId)).defaultInboxAccount).toBeNull();
	});

	it('falls back when a regular inbox or a forwarding source is removed', async () => {
		await userService.setDefaultInbox(context, { accountId: secondary.accountId }, ownerId);
		await db().update(account).set({ isDel: isDel.DELETE }).where(eq(account.accountId, secondary.accountId)).run();
		expect((await userService.loginUserInfo(context, ownerId)).defaultInboxAccount).toBeNull();

		await userService.setDefaultInbox(context, { accountId: forwarded.accountId }, ownerId);
		expect((await userService.loginUserInfo(context, ownerId)).defaultInboxAccount.accountId).toBe(forwarded.accountId);
		await db().update(forwardSource).set({ isDel: isDel.DELETE }).where(eq(forwardSource.accountId, forwarded.accountId)).run();
		expect((await userService.loginUserInfo(context, ownerId)).defaultInboxAccount).toBeNull();
		await expect(userService.setDefaultInbox(context, { accountId: forwarded.accountId }, ownerId)).rejects.toThrow();
	});
});
