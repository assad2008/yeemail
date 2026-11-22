import { and, asc, count, eq, inArray, sql } from 'drizzle-orm';
import orm from '../entity/orm';
import label from '../entity/label';
import emailLabel from '../entity/email-label';
import email from '../entity/email';
import BizError from '../error/biz-error';
import { t } from '../i18n/i18n';
import emailScope from '../lib/email-scope';
import { chunkForBind } from '../lib/d1-limit';

const TYPE_LABEL = 0;
const TYPE_FOLDER = 1;
const MAX_LABELS = 50;
const MAX_NAME = 40;
// email_label 的 userId/emailId/labelId 共 3 列。
const EMAIL_LABEL_COLUMNS = 3;

function normalizeName(value) {
	return String(value ?? '').trim().slice(0, MAX_NAME);
}

function normalizeColor(value) {
	const color = String(value ?? '').trim();
	return /^#[0-9a-fA-F]{6}$/.test(color) ? color.toLowerCase() : '';
}

function normalizeType(value) {
	return Number(value) === TYPE_FOLDER ? TYPE_FOLDER : TYPE_LABEL;
}

const labelService = {

	async list(c, userId) {
		const [rows, countRows] = await Promise.all([
			orm(c).select().from(label)
				.where(eq(label.userId, userId))
				.orderBy(asc(label.sort), asc(label.labelId))
				.all(),
			orm(c).select({
				labelId: emailLabel.labelId,
				total: count(),
				unread: sql`SUM(CASE WHEN ${email.unread} = 0 THEN 1 ELSE 0 END)`.as('unread')
			})
				.from(emailLabel)
				.innerJoin(email, eq(email.emailId, emailLabel.emailId))
				.where(and(eq(emailLabel.userId, userId), eq(email.isDel, 0)))
				.groupBy(emailLabel.labelId)
				.all()
		]);

		const countMap = new Map(countRows.map(row => [row.labelId, row]));
		return rows.map(row => {
			const stat = countMap.get(row.labelId);
			return {
				...row,
				total: stat?.total || 0,
				unread: stat?.unread || 0
			};
		});
	},

	async save(c, params, userId) {
		const name = normalizeName(params.name);
		if (!name) {
			throw new BizError(t('labelNameRequired'));
		}

		const type = normalizeType(params.type);
		const color = normalizeColor(params.color);
		const labelId = Number(params.labelId) || 0;

		if (labelId) {
			const row = await this.selectOwn(c, labelId, userId);
			await orm(c).update(label).set({
				name,
				color,
				type,
				updateTime: sql`CURRENT_TIMESTAMP`
			}).where(eq(label.labelId, row.labelId)).run();
			return this.selectOwn(c, labelId, userId);
		}

		const totalRow = await orm(c).select({ total: count() }).from(label)
			.where(eq(label.userId, userId)).get();
		if ((totalRow?.total || 0) >= MAX_LABELS) {
			throw new BizError(t('labelLimitReached'));
		}

		const lastRow = await orm(c).select({ sort: label.sort }).from(label)
			.where(eq(label.userId, userId))
			.orderBy(sql`${label.sort} DESC`, sql`${label.labelId} DESC`)
			.limit(1)
			.get();

		return orm(c).insert(label).values({
			userId,
			name,
			type,
			color,
			sort: (lastRow?.sort || 0) + 1
		}).returning().get();
	},

	async selectOwn(c, labelId, userId) {
		const id = Number(labelId);
		if (!Number.isInteger(id) || id <= 0) {
			throw new BizError(t('notExistData'));
		}
		const row = await orm(c).select().from(label)
			.where(and(eq(label.labelId, id), eq(label.userId, userId)))
			.get();
		if (!row) {
			throw new BizError(t('notExistData'));
		}
		return row;
	},

	async remove(c, params, userId) {
		const row = await this.selectOwn(c, params.labelId, userId);
		await orm(c).delete(emailLabel)
			.where(and(eq(emailLabel.userId, userId), eq(emailLabel.labelId, row.labelId)))
			.run();
		await orm(c).delete(label)
			.where(and(eq(label.labelId, row.labelId), eq(label.userId, userId)))
			.run();
	},

	// 追加/移除标签。文件夹走 setFolder，避免同一封信挂两个文件夹。
	async assign(c, params, userId) {
		const emailIds = await emailScope.resolveEmailIds(c, userId, params);
		if (emailIds.length === 0) {
			return 0;
		}

		const labelIds = emailScope.normalizeIds(params.labelIds);
		if (labelIds.length === 0) {
			return 0;
		}

		const owned = await orm(c).select({ labelId: label.labelId }).from(label)
			.where(and(
				eq(label.userId, userId),
				eq(label.type, TYPE_LABEL),
				inArray(label.labelId, labelIds)
			))
			.all();
		const ownedIds = owned.map(row => row.labelId);
		if (ownedIds.length === 0) {
			throw new BizError(t('notExistData'));
		}

		if (params.action === 'remove') {
			// userId + emailIds + labelIds 同一条语句，按标签数反算每批邮件数。
			for (const chunk of chunkForBind(emailIds, 1, 1 + ownedIds.length)) {
				await orm(c).delete(emailLabel).where(and(
					eq(emailLabel.userId, userId),
					inArray(emailLabel.emailId, chunk),
					inArray(emailLabel.labelId, ownedIds)
				)).run();
			}
			return emailIds.length;
		}

		const values = [];
		for (const emailId of emailIds) {
			for (const labelId of ownedIds) {
				values.push({ userId, emailId, labelId });
			}
		}

		for (const chunk of chunkForBind(values, EMAIL_LABEL_COLUMNS)) {
			await orm(c).insert(emailLabel)
				.values(chunk)
				.onConflictDoNothing()
				.run();
		}

		return emailIds.length;
	},

	// 设置文件夹（互斥）：labelId 为 0 表示移出文件夹。
	async setFolder(c, params, userId) {
		const emailIds = await emailScope.resolveEmailIds(c, userId, params);
		if (emailIds.length === 0) {
			return 0;
		}

		// 先校验目标文件夹，避免目标非法时清空了原来的文件夹。
		const targetId = Number(params.labelId) || 0;
		let target = null;
		if (targetId) {
			target = await this.selectOwn(c, targetId, userId);
			if (target.type !== TYPE_FOLDER) {
				throw new BizError(t('notExistData'));
			}
		}

		const folderRows = await orm(c).select({ labelId: label.labelId }).from(label)
			.where(and(eq(label.userId, userId), eq(label.type, TYPE_FOLDER)))
			.all();
		const folderIds = folderRows.map(row => row.labelId);

		if (folderIds.length > 0) {
			// userId + emailIds + folderIds 同一条语句，按文件夹数反算每批邮件数。
			for (const chunk of chunkForBind(emailIds, 1, 1 + folderIds.length)) {
				await orm(c).delete(emailLabel).where(and(
					eq(emailLabel.userId, userId),
					inArray(emailLabel.emailId, chunk),
					inArray(emailLabel.labelId, folderIds)
				)).run();
			}
		}

		if (!target) {
			return emailIds.length;
		}

		const values = emailIds.map(emailId => ({ userId, emailId, labelId: target.labelId }));
		for (const chunk of chunkForBind(values, EMAIL_LABEL_COLUMNS)) {
			await orm(c).insert(emailLabel)
				.values(chunk)
				.onConflictDoNothing()
				.run();
		}

		return emailIds.length;
	},

	// 邮件被彻底删除时同步清理关联，避免 email_label 留孤儿行。
	async removeByEmailIds(c, emailIds) {
		const ids = emailScope.normalizeIds(emailIds);
		if (ids.length === 0) {
			return;
		}
		for (const chunk of chunkForBind(ids, 1)) {
			await orm(c).delete(emailLabel).where(inArray(emailLabel.emailId, chunk)).run();
		}
	},

	async removeByUserIds(c, userIds) {
		const ids = emailScope.normalizeIds(userIds);
		if (ids.length === 0) {
			return;
		}
		await orm(c).delete(emailLabel).where(inArray(emailLabel.userId, ids)).run();
		await orm(c).delete(label).where(inArray(label.userId, ids)).run();
	},

	// 列表/详情用：一次查出这批邮件的标签，避免逐封查询。
	async labelsByEmailIds(c, userId, emailIds) {
		const ids = emailScope.normalizeIds(emailIds);
		if (ids.length === 0) {
			return new Map();
		}

		const rows = await orm(c).select({
			emailId: emailLabel.emailId,
			labelId: label.labelId,
			name: label.name,
			color: label.color,
			type: label.type
		})
			.from(emailLabel)
			.innerJoin(label, eq(label.labelId, emailLabel.labelId))
			.where(and(eq(emailLabel.userId, userId), inArray(emailLabel.emailId, ids)))
			.all();

		const map = new Map();
		for (const row of rows) {
			if (!map.has(row.emailId)) {
				map.set(row.emailId, []);
			}
			map.get(row.emailId).push({
				labelId: row.labelId,
				name: row.name,
				color: row.color,
				type: row.type
			});
		}
		return map;
	}
};

export default labelService;
