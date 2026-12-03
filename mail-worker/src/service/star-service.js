import orm from '../entity/orm';
import { star } from '../entity/star';
import emailService from './email-service';
import BizError from '../error/biz-error';
import { and, count, desc, eq, lt, sql, inArray } from 'drizzle-orm';
import email from '../entity/email';
import { emailListColumns, emailBriefColumns } from '../lib/email-list-columns';
import { isDel } from '../const/entity-const';
import attService from "./att-service";
import { t } from '../i18n/i18n'
import proxyService from './proxy-service';
const starService = {

	async add(c, params, userId) {
		const { emailId } = params;
		const email = await emailService.selectById(c, emailId);
		if (!email) {
			throw new BizError(t('starNotExistEmail'));
		}
		if (email.userId !== userId) {
			throw new BizError(t('starNotExistEmail'));
		}
		const exist = await orm(c).select().from(star).where(
			and(
				eq(star.userId, userId),
				eq(star.emailId, emailId)))
			.get()

		if (exist) {
			return
		}

		// 并发收藏由唯一索引兜底，冲突时按“已收藏”处理而不是 500。
		await orm(c).insert(star).values({ userId, emailId }).onConflictDoNothing().run();
	},

	async cancel(c, params, userId) {
		const { emailId } = params;
		await orm(c).delete(star).where(
			and(
				eq(star.userId, userId),
				eq(star.emailId, emailId)))
			.run();
	},

	async list(c, params, userId) {
		let { emailId, page, size, full } = params;
		emailId = Number(emailId) || 0;
		page = Number(page);
		size = Number(size);
		const usePage = Number.isInteger(page) && page >= 1;
		// LIMIT -1 / NULL 会退化成“返回全部”，这里统一钳到 1..50。
		if (!Number.isInteger(size) || size <= 0) {
			size = usePage ? 25 : 20;
		}
		if (size > 50) {
			size = 50;
		}
		full = Number(full) === 1;
		const columns = full ? emailListColumns : emailBriefColumns;

		const baseConditions = [
			eq(star.userId, userId),
			eq(email.isDel, isDel.NORMAL)
		];
		const listConditions = !usePage && emailId
			? [...baseConditions, lt(star.emailId, emailId)]
			: baseConditions;

		const query = orm(c).select({
			isStar: sql`1`.as('isStar'),
			starId: star.starId,
			...columns
		}).from(star)
			.leftJoin(email, eq(email.emailId, star.emailId))
			.where(and(...listConditions))
			.orderBy(desc(star.emailId));

		const listQuery = usePage
			? query.limit(size).offset((page - 1) * size).all()
			: query.limit(size).all();

		const totalQuery = orm(c).select({ total: count() })
			.from(star)
			.leftJoin(email, eq(email.emailId, star.emailId))
			.where(and(...baseConditions))
			.get();

		const [list, totalRow] = await Promise.all([listQuery, totalQuery]);

		if (full) {
			const emailIds = list.map(item => item.emailId);
			const attsList = await attService.selectByEmailIds(c, emailIds);
			list.forEach(emailRow => {
				emailRow.attList = attsList.filter(attsRow => attsRow.emailId === emailRow.emailId);
			});
			// 星标完整查询同样走图片代理改写。
			await proxyService.rewriteList(c, list);
		} else {
			list.forEach(emailRow => {
				emailRow.listText = emailService.toListText(emailRow);
				delete emailRow.text;
				delete emailRow.content;
			});
		}

		return { list, total: Number(totalRow?.total ?? 0) };
	},
	async removeByEmailIds(c, emailIds) {
		await orm(c).delete(star).where(inArray(star.emailId, emailIds)).run();
	},

	async removeByUserIds(c, userIds) {
		await orm(c).delete(star).where(inArray(star.userId, userIds)).run();
	}
};

export default starService;
