import { describe, expect, it, beforeAll } from 'vitest';
import { env } from 'cloudflare:test';
import { eq } from 'drizzle-orm';
import { dbInit } from '../src/init/init.js';
import { isDel } from '../src/const/entity-const.js';
import orm from '../src/entity/orm.js';
import account from '../src/entity/account.js';
import user from '../src/entity/user.js';
import emailEntity from '../src/entity/email.js';
import forwardSource from '../src/entity/forward-source.js';
import forwardSourceService from '../src/service/forward-source-service.js';
import emailService from '../src/service/email-service.js';

// 「全部邮件」列表的代收来源集成测试：真实 D1（miniflare）+ 真实分页查询。
// 覆盖：转发邮件带上来源邮箱/服务商/颜色，普通邮件不带；brief / full / latest 三条查询路径一致。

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
let normalAccountId = 0;
let forwardAccountId = 0;
let normalEmailId = 0;
let forwardEmailId = 0;
let source = null;

beforeAll(async () => {
	await dbInit.init(c());

	const userRow = await db().insert(user).values({
		email: 'all-list-source@example.com',
		password: 'test-hash',
		salt: 'test-salt'
	}).returning().get();
	userId = userRow.userId;

	const normalRow = await db().insert(account).values({
		email: 'all-list-source@example.com',
		userId,
		name: 'owner'
	}).returning().get();
	normalAccountId = normalRow.accountId;

	source = await forwardSourceService.create(c(), {
		provider: 'qq',
		sourceEmail: 'work@qq.com',
		displayName: '工作 QQ',
		domain: 'example.com'
	}, userId);
	forwardAccountId = source.accountId;

	const normalEmail = await db().insert(emailEntity).values({
		accountId: normalAccountId,
		userId,
		sendEmail: 'alice@example.net',
		name: 'Alice',
		subject: 'plain mail',
		recipient: '[]',
		toEmail: 'all-list-source@example.com',
		type: 0,
		status: 0
	}).returning().get();
	normalEmailId = normalEmail.emailId;

	const forwardEmail = await db().insert(emailEntity).values({
		accountId: forwardAccountId,
		userId,
		sendEmail: 'bob@example.net',
		name: 'Bob',
		subject: 'forwarded mail',
		recipient: '[]',
		toEmail: source.receiveEmail,
		type: 0,
		status: 0
	}).returning().get();
	forwardEmailId = forwardEmail.emailId;
});

async function listPage(full) {
	const data = await emailService.allList(c(), {
		page: 1,
		size: 50,
		type: 'receive',
		timeSort: 0,
		full
	});
	return data.list;
}

function pick(list, emailId) {
	return list.find(item => Number(item.emailId) === Number(emailId));
}

describe('all email list forward source', () => {
	it('brief 列表返回转发来源地址与服务商', async () => {
		const list = await listPage(0);

		const forwarded = pick(list, forwardEmailId);
		expect(forwarded).toBeTruthy();
		expect(forwarded.forwardSourceEmail).toBe('work@qq.com');
		expect(forwarded.forwardSourceProvider).toBe('qq');
		expect(forwarded.forwardSourceColor).toBeTruthy();

		const plain = pick(list, normalEmailId);
		expect(plain).toBeTruthy();
		expect(plain.forwardSourceEmail || '').toBe('');
	});

	it('full 列表同样带来源字段', async () => {
		const list = await listPage(1);
		const forwarded = pick(list, forwardEmailId);
		expect(forwarded?.forwardSourceEmail).toBe('work@qq.com');
		expect(forwarded?.forwardSourceProvider).toBe('qq');
	});

	it('latest 补拉（实时推送）也带来源字段', async () => {
		const list = await emailService.allEmailLatest(c(), { emailId: 0 });
		const forwarded = pick(list, forwardEmailId);
		expect(forwarded?.forwardSourceEmail).toBe('work@qq.com');
	});

	it('代收来源被删除后历史邮件仍能显示来源', async () => {
		await db().update(forwardSource).set({ isDel: 1 }).where(
			eq(forwardSource.sourceId, source.sourceId)
		).run();

		const list = await listPage(0);
		expect(pick(list, forwardEmailId)?.forwardSourceEmail).toBe('work@qq.com');

		await db().update(forwardSource).set({ isDel: 0 }).where(
			eq(forwardSource.sourceId, source.sourceId)
		).run();
	});

	it('excludes deleted mail from the list, count, and live updates while keeping it in Trash', async () => {
		const subject = 'all-mail deletion regression';
		const message = {
			userId,
			accountId: normalAccountId,
			subject,
			name: 'Sender',
			sendEmail: 'sender@example.net',
			recipient: '[]',
			toEmail: 'all-list-source@example.com',
		};
		const [active, deleted] = await db().insert(emailEntity).values([
			{ ...message, isDel: isDel.NORMAL },
			{ ...message, isDel: isDel.DELETE },
		]).returning({ emailId: emailEntity.emailId }).all();

		const page = await emailService.allList(c(), { page: 1, size: 1, type: 'all', text: subject, searchType: 'subject', full: 0 });
		expect(page.list.map(item => item.emailId)).toEqual([active.emailId]);
		expect(page.total).toBe(1);
		expect(page.latestEmail.emailId).toBe(active.emailId);

		const latest = await emailService.allEmailLatest(c(), { emailId: active.emailId - 1 });
		expect(latest.map(item => item.emailId)).toEqual([active.emailId]);

		const trash = await emailService.deletedList(c(), { page: 1, full: 0 }, userId);
		expect(pick(trash.list, deleted.emailId)).toBeTruthy();
	});
});
