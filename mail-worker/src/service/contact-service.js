import orm from '../entity/orm';
import contact from '../entity/contact';
import { and, count, desc, eq, inArray, like, ne, or, sql } from 'drizzle-orm';
import BizError from '../error/biz-error';
import verifyUtils from '../utils/verify-utils';
import { t } from '../i18n/i18n';
import { chunkForBind } from '../lib/d1-limit';

const MAX_PAGE_SIZE = 100;
const MAX_IMPORT = 500;
// userId/email/name/remark/groupName 共 5 列，按 D1 绑定参数上限分片。
const CONTACT_COLUMNS = 5;

function normalizeEmail(value) {
	return String(value ?? '').trim().toLowerCase();
}

function normalizeText(value, maxLength) {
	return String(value ?? '').trim().slice(0, maxLength);
}

function parseSize(value) {
	const size = Number(value);
	if (!Number.isInteger(size) || size <= 0) {
		return 50;
	}
	return Math.min(size, MAX_PAGE_SIZE);
}

const contactService = {

	async list(c, params, userId) {
		const size = parseSize(params.size);
		const keyword = normalizeText(params.keyword, 60);
		const conditions = [eq(contact.userId, userId)];

		if (keyword) {
			const pattern = `%${keyword}%`;
			conditions.push(or(
				like(contact.email, pattern),
				like(contact.name, pattern),
				like(contact.groupName, pattern)
			));
		}

		return orm(c).select().from(contact)
			.where(and(...conditions))
			.orderBy(desc(contact.updateTime), desc(contact.contactId))
			.limit(size)
			.all();
	},

	// 联系人管理页：按页返回，带总数。
	async page(c, params, userId) {
		const size = params.size ? parseSize(params.size) : 20;
		const page = Math.max(Number(params.page) || 1, 1);
		const keyword = normalizeText(params.keyword, 60);
		const conditions = [eq(contact.userId, userId)];

		if (keyword) {
			const pattern = `%${keyword}%`;
			conditions.push(or(
				like(contact.email, pattern),
				like(contact.name, pattern),
				like(contact.groupName, pattern)
			));
		}

		const totalQuery = orm(c).select({ total: count() }).from(contact)
			.where(and(...conditions))
			.get();

		const listQuery = orm(c).select().from(contact)
			.where(and(...conditions))
			.orderBy(desc(contact.updateTime), desc(contact.contactId))
			.limit(size)
			.offset((page - 1) * size)
			.all();

		const [list, totalRow] = await Promise.all([listQuery, totalQuery]);

		return { list, total: totalRow?.total ?? 0 };
	},

	async add(c, params, userId) {
		const email = normalizeEmail(params.email);
		if (!email || !verifyUtils.isEmail(email)) {
			throw new BizError(t('notEmail'));
		}

		const name = normalizeText(params.name, 60);
		const remark = normalizeText(params.remark, 200);
		const groupName = normalizeText(params.groupName, 40);

		const exist = await orm(c).select().from(contact).where(and(
			eq(contact.userId, userId),
			sql`${contact.email} COLLATE NOCASE = ${email}`
		)).get();

		if (exist) {
			await orm(c).update(contact).set({
				name: name || exist.name,
				remark: params.remark !== undefined ? remark : exist.remark,
				groupName: params.groupName !== undefined ? groupName : exist.groupName,
				updateTime: sql`CURRENT_TIMESTAMP`
			}).where(eq(contact.contactId, exist.contactId)).run();

			return orm(c).select().from(contact).where(eq(contact.contactId, exist.contactId)).get();
		}

		return orm(c).insert(contact).values({ userId, email, name, remark, groupName }).returning().get();
	},

	async update(c, params, userId) {
		const contactId = Number(params.contactId);
		if (!Number.isInteger(contactId) || contactId <= 0) {
			throw new BizError(t('notExistData'));
		}

		const patch = { updateTime: sql`CURRENT_TIMESTAMP` };
		if (params.email !== undefined) {
			const email = normalizeEmail(params.email);
			if (!email || !verifyUtils.isEmail(email)) {
				throw new BizError(t('notEmail'));
			}
			const exist = await orm(c).select({ contactId: contact.contactId }).from(contact).where(and(
				eq(contact.userId, userId),
				sql`${contact.email} COLLATE NOCASE = ${email}`,
				ne(contact.contactId, contactId)
			)).get();
			if (exist) {
				throw new BizError(t('contactEmailExist'));
			}
			patch.email = email;
		}
		if (params.name !== undefined) patch.name = normalizeText(params.name, 60);
		if (params.remark !== undefined) patch.remark = normalizeText(params.remark, 200);
		if (params.groupName !== undefined) patch.groupName = normalizeText(params.groupName, 40);

		const result = await orm(c).update(contact).set(patch)
			.where(and(eq(contact.contactId, contactId), eq(contact.userId, userId)))
			.returning().get();

		if (!result) {
			throw new BizError(t('notExistData'));
		}
		return result;
	},

	async remove(c, params, userId) {
		const ids = String(params.contactIds || '')
			.split(',')
			.map(Number)
			.filter(id => Number.isInteger(id) && id > 0)
			.slice(0, MAX_PAGE_SIZE);

		if (ids.length === 0) {
			return;
		}

		for (const chunk of chunkForBind(ids, 1, 1)) {
			await orm(c).delete(contact).where(and(
				eq(contact.userId, userId),
				inArray(contact.contactId, chunk)
			)).run();
		}
	},

	// 发件后自动收集收件人；已存在则保持原名，不覆盖。
	async record(c, params, userId) {
		const rawList = Array.isArray(params?.list) ? params.list : [];
		const rows = [];
		const seen = new Set();

		for (const item of rawList.slice(0, 50)) {
			const email = normalizeEmail(typeof item === 'string' ? item : item?.email);
			if (!email || seen.has(email) || !verifyUtils.isEmail(email)) {
				continue;
			}
			seen.add(email);
			rows.push({ userId, email, name: '', remark: '', groupName: '' });
		}

		await this.insertIgnore(c, rows);
	},

	// 从旧版本地通讯录导入：只补不覆盖，保留已有备注/分组。
	async import(c, params, userId) {
		const rawList = Array.isArray(params?.list) ? params.list : [];
		const rows = [];
		const seen = new Set();

		for (const item of rawList.slice(0, MAX_IMPORT)) {
			const email = normalizeEmail(typeof item === 'string' ? item : item?.email);
			if (!email || seen.has(email) || !verifyUtils.isEmail(email)) {
				continue;
			}
			seen.add(email);
			rows.push({
				userId,
				email,
				name: normalizeText(typeof item === 'string' ? '' : item?.name, 60),
				remark: '',
				groupName: normalizeText(typeof item === 'string' ? '' : item?.groupName, 40)
			});
		}

		await this.insertIgnore(c, rows);
	},

	// 50 条 × 5 列 = 250 个绑定参数，会超过 D1 的 100 上限；按列数反算每批行数。
	async insertIgnore(c, rows) {
		for (const chunk of chunkForBind(rows, CONTACT_COLUMNS)) {
			await orm(c).insert(contact).values(chunk).onConflictDoNothing().run();
		}
	}
};

export default contactService;
