import { beforeAll, describe, expect, it } from 'vitest';
import { env } from 'cloudflare:test';
import { eq } from 'drizzle-orm';
import orm from '../src/entity/orm.js';
import { dbInit } from '../src/init/init.js';
import account from '../src/entity/account.js';
import user from '../src/entity/user.js';
import role from '../src/entity/role.js';
import rolePerm from '../src/entity/role-perm.js';
import perm from '../src/entity/perm.js';
import emailRow from '../src/entity/email.js';
import { emailAi } from '../src/entity/email-ai.js';
import aiRepo from '../src/service/ai/ai-repo.js';
import aiService from '../src/service/ai-service.js';
import permService from '../src/service/perm-service.js';
import loginService from '../src/service/login-service.js';
import userService from '../src/service/user-service.js';
import r2Service from '../src/service/r2-service.js';
import cryptoUtils from '../src/utils/crypto-utils.js';

// 与其它集成测试一致的最小 Hono 上下文替身。
const context = {
	env,
	req: { header: name => (name === 'x-init-secret' ? env.jwt_secret : '') },
	set() {},
	get() { return undefined; },
	text: value => value
};

// 带上登录用户的上下文：权限上界依赖 c.get('user')。
function asUser(userRow) {
	return {
		...context,
		get: key => (key === 'user' ? { userId: userRow.userId, email: userRow.email } : undefined)
	};
}

const db = () => orm(context);

async function insertUserWithRole(email, roleId) {
	const row = await db().insert(user).values({ email, password: 'test-hash', salt: 'test-salt', type: roleId }).returning().get();
	await db().insert(account).values({ email, userId: row.userId }).run();
	return row;
}

async function insertRole(name, permKeys) {
	const roleRow = await db().insert(role).values({ name, key: name, banEmail: '', availDomain: '' }).returning().get();
	const perms = await db().select().from(perm).all();
	const ids = perms.filter(item => permKeys.includes(item.permKey)).map(item => item.permId);

	for (const permId of ids) {
		await db().insert(rolePerm).values({ permId, roleId: roleRow.roleId }).run();
	}

	return roleRow;
}

async function loadUser(userId) {
	return db().select().from(user).where(eq(user.userId, userId)).get();
}

let ownerId;
let otherId;
let limitedRole;
let powerfulRole;
let otherEmailId;

beforeAll(async () => {
	await dbInit.init(context);

	powerfulRole = await insertRole('it-security-powerful', ['setting:set', 'user:query']);
	limitedRole = await insertRole('it-security-limited', ['email:send']);

	const owner = await insertUserWithRole('it-security-owner@example.com', limitedRole.roleId);
	const other = await insertUserWithRole('it-security-other@example.com', powerfulRole.roleId);
	ownerId = owner.userId;
	otherId = other.userId;

	const accountRow = await db().insert(account).values({ email: 'it-security-target@example.com', userId: otherId }).returning().get();
	const mail = await db().insert(emailRow).values({
		accountId: accountRow.accountId,
		userId: otherId,
		toEmail: 'it-security-target@example.com',
		subject: '别人的邮件',
		recipient: '[]',
		threadKey: 'it-security-thread',
		createTime: '2026-01-01 00:00:00'
	}).returning().get();
	otherEmailId = mail.emailId;

	await db().insert(emailAi).values({
		emailId: otherEmailId,
		userId: otherId,
		summary: '别人邮件的摘要',
		otpCode: '654321',
		magicLink: 'https://example.com/magic'
	}).run();
});

describe('AI 元数据归属隔离（/ai/meta 越权）', () => {
	it('按 emailId 只能读到自己的 AI 结果', async () => {
		const map = await aiRepo.selectMany(context, [otherEmailId], ownerId);
		expect(map.size).toBe(0);

		const own = await aiRepo.selectMany(context, [otherEmailId], otherId);
		expect(own.get(otherEmailId)?.otpCode).toBe('654321');
	});

	it('没有 userId 时一律返回空，不再回退成全局匹配', async () => {
		expect((await aiRepo.selectMany(context, [otherEmailId])).size).toBe(0);
		expect((await aiRepo.selectMany(context, [otherEmailId], 0)).size).toBe(0);
	});

	it('aiService.meta 只返回调用者自己的条目', async () => {
		const mine = await aiService.meta(context, ownerId, [otherEmailId]);
		expect(Object.keys(mine.items)).toHaveLength(0);

		const theirs = await aiService.meta(context, otherId, [otherEmailId]);
		expect(theirs.items[otherEmailId]?.otpCode).toBe('654321');
	});
});

describe('超管邮箱不可被注册', () => {
	const expectRejected = error => {
		expect(error.message).toMatch(/该邮箱不可注册|This email address cannot be registered/);
	};

	it('注册接口拒绝超管地址', async () => {
		const error = await loginService.register(context, { email: env.admin, password: '123456' }).catch(e => e);
		expectRejected(error);
	});

	it('后台建号接口同样拒绝', async () => {
		const error = await userService.add(context, { email: env.admin, password: '123456' }).catch(e => e);
		expectRejected(error);
	});
});

describe('公共对象路由不能读 KV 业务键', () => {
	it('setting: / auth-uid: / public_key: / raw/ 都按不存在处理', async () => {
		for (const key of ['setting:', 'auth-uid:1', 'public_key:', 'raw/1.eml']) {
			expect(await r2Service.toObjResp(context, key)).toBeNull();
		}
	});
});

describe('委派权限上界', () => {
	it('不能把高于自己的角色发给别人', async () => {
		const caller = await loadUser(ownerId);
		await expect(permService.assertRoleWithinCaller(asUser(caller), powerfulRole.roleId)).rejects
			.toThrow(/不能授予自己未拥有的权限|Cannot grant permissions you do not have/);

		// 同一个角色自己用是允许的。
		await expect(permService.assertRoleWithinCaller(asUser(caller), limitedRole.roleId)).resolves.toBeUndefined();
	});

	it('不能操作权限更高的账号', async () => {
		const caller = await loadUser(ownerId);
		await expect(permService.assertTargetUserWithinCaller(asUser(caller), otherId)).rejects.toThrow();
	});

	it('超管不受上界限制', async () => {
		const admin = { userId: 9999, email: env.admin };
		await expect(permService.assertRoleWithinCaller(asUser(admin), powerfulRole.roleId)).resolves.toBeUndefined();
		await expect(permService.assertTargetUserWithinCaller(asUser(admin), otherId)).resolves.toBeUndefined();
	});
});

describe('登录节流与防枚举', () => {
	const unknownEmail = 'it-security-nobody@example.com';
	const ownerEmail = 'it-security-owner@example.com';
	const failKey = `login-fail:${ownerEmail}`;

	it('未知邮箱与密码错误返回同一文案', async () => {
		const unknown = await loginService.login(context, { email: unknownEmail, password: 'wrong' }).catch(e => e);
		const wrong = await loginService.login(context, { email: ownerEmail, password: 'wrong' }).catch(e => e);

		expect(unknown.message).toMatch(/邮箱或密码错误|Email or password is incorrect/);
		expect(wrong.message).toBe(unknown.message);
	});

	it('失败次数达到阈值后锁定该邮箱', async () => {
		expect(Number(await env.kv.get(failKey)) || 0).toBeGreaterThan(0);

		await env.kv.put(failKey, '10', { expirationTtl: 900 });

		const blocked = await loginService.login(context, { email: ownerEmail, password: 'wrong' }).catch(e => e);
		expect(blocked.message).toMatch(/登录尝试次数过多|Too many login attempts/);

		await env.kv.delete(failKey);
	});

	it('正确密码仍然可以登录并清空计数', async () => {
		const { salt, hash } = await cryptoUtils.hashPassword('correct-password');
		await db().update(user).set({ password: hash, salt }).where(eq(user.userId, ownerId)).run();
		await env.kv.put(failKey, '3', { expirationTtl: 900 });

		const token = await loginService.login(context, { email: ownerEmail, password: 'correct-password' });
		expect(typeof token).toBe('string');
		expect(await env.kv.get(failKey)).toBeNull();
	});
});
