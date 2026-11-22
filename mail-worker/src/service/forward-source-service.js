import { and, asc, count, eq, inArray, sql } from 'drizzle-orm';
import dayjs from 'dayjs';
import orm from '../entity/orm';
import account from '../entity/account';
import email from '../entity/email';
import emailLabel from '../entity/email-label';
import forwardSource from '../entity/forward-source';
import label from '../entity/label';
import BizError from '../error/biz-error';
import { t } from '../i18n/i18n';
import { accountConst, emailConst, forwardSourceConst, isDel, settingConst } from '../const/entity-const';
import accountService from './account-service';
import userService from './user-service';
import roleService from './role-service';
import settingService from './setting-service';
import emailService from './email-service';
import emailUtils from '../utils/email-utils';
import verifyUtils from '../utils/verify-utils';
import forwardUtils from '../utils/forward-utils';

// 每用户默认最多 20 个代收来源，可用环境变量 forward_source_limit 覆盖。
const DEFAULT_MAX_FORWARD_SOURCE = 20;
const MAX_DISPLAY_NAME = 30;
const STATUS_LIST = [
	forwardSourceConst.status.PENDING,
	forwardSourceConst.status.ACTIVE,
	forwardSourceConst.status.PAUSED
];

function maxForwardSource(env) {
	const value = Number(env?.forward_source_limit);
	return Number.isInteger(value) && value > 0 ? value : DEFAULT_MAX_FORWARD_SOURCE;
}

function normalizeColor(value) {
	const color = String(value ?? '').trim();
	return /^#[0-9a-fA-F]{6}$/.test(color) ? color.toLowerCase() : '';
}

function normalizeStatus(value) {
	const status = String(value ?? '').trim().toLowerCase();
	return STATUS_LIST.includes(status) ? status : '';
}

function normalizeDomain(value) {
	return String(value ?? '').trim().replace(/^@+/, '').toLowerCase();
}

function parseDomainList(value) {
	return String(value || '')
		.split(',')
		.map(item => item.trim().toLowerCase())
		.filter(Boolean);
}

const forwardSourceService = {

	toDto(row, unreadCount = 0) {
		if (!row) {
			return null;
		}
		return {
			sourceId: row.sourceId,
			accountId: row.accountId,
			provider: row.provider,
			displayName: row.displayName,
			sourceEmail: row.sourceEmail,
			receiveEmail: row.receiveEmail,
			color: row.color,
			status: row.status,
			autoLabelId: row.autoLabelId,
			replyAccountId: row.replyAccountId,
			strictMatch: row.strictMatch,
			verifyEmailId: row.verifyEmailId,
			receivedCount: row.receivedCount,
			lastReceivedAt: row.lastReceivedAt || '',
			sort: row.sort,
			unreadCount: Number(unreadCount || 0)
		};
	},

	async list(c, userId) {
		const rows = await orm(c).select({
			sourceId: forwardSource.sourceId,
			accountId: forwardSource.accountId,
			provider: forwardSource.provider,
			displayName: forwardSource.displayName,
			sourceEmail: forwardSource.sourceEmail,
			receiveEmail: forwardSource.receiveEmail,
			color: forwardSource.color,
			status: forwardSource.status,
			autoLabelId: forwardSource.autoLabelId,
			replyAccountId: forwardSource.replyAccountId,
			strictMatch: forwardSource.strictMatch,
			verifyEmailId: forwardSource.verifyEmailId,
			receivedCount: forwardSource.receivedCount,
			lastReceivedAt: forwardSource.lastReceivedAt,
			sort: forwardSource.sort
		})
			.from(forwardSource)
			.innerJoin(account, eq(account.accountId, forwardSource.accountId))
			.where(and(
				eq(forwardSource.userId, userId),
				eq(forwardSource.isDel, isDel.NORMAL),
				eq(account.isDel, isDel.NORMAL)
			))
			.orderBy(asc(forwardSource.sort), asc(forwardSource.sourceId))
			.all();

		if (rows.length === 0) {
			return [];
		}

		const unreadMap = await this.unreadMap(c, userId, rows.map(row => row.accountId));
		return rows.map(row => this.toDto(row, unreadMap.get(row.accountId) || 0));
	},

	// 侧边栏未读角标：口径与 emailService.unreadCounts 保持一致（未删、未归档、未读）。
	async unreadMap(c, userId, accountIds) {
		const ids = [...new Set((accountIds || []).map(Number).filter(id => Number.isInteger(id) && id > 0))];
		if (ids.length === 0) {
			return new Map();
		}

		const rows = await orm(c).select({
			accountId: email.accountId,
			total: count()
		})
			.from(email)
			.where(and(
				eq(email.userId, userId),
				eq(email.type, emailConst.type.RECEIVE),
				eq(email.isDel, isDel.NORMAL),
				eq(email.archived, 0),
				eq(email.unread, emailConst.unread.UNREAD),
				inArray(email.accountId, ids)
			))
			.groupBy(email.accountId)
			.all();

		return new Map(rows.map(row => [row.accountId, Number(row.total || 0)]));
	},

	async countUserForwardSource(c, userId) {
		const { num } = await orm(c).select({ num: count() }).from(forwardSource).where(and(
			eq(forwardSource.userId, userId),
			eq(forwardSource.isDel, isDel.NORMAL)
		)).get();
		return num;
	},

	async selectOwn(c, sourceId, userId) {
		const id = Number(sourceId);
		if (!Number.isInteger(id) || id <= 0) {
			throw new BizError(t('forwardSourceNotExist'));
		}

		const row = await orm(c).select().from(forwardSource).where(and(
			eq(forwardSource.sourceId, id),
			eq(forwardSource.userId, userId),
			eq(forwardSource.isDel, isDel.NORMAL)
		)).get();

		if (!row) {
			throw new BizError(t('forwardSourceNotExist'));
		}
		return row;
	},

	// 收信管道入口：按 account_id 取仍然有效的代收来源。
	selectByAccountId(c, accountId) {
		return orm(c).select().from(forwardSource).where(and(
			eq(forwardSource.accountId, Number(accountId) || 0),
			eq(forwardSource.isDel, isDel.NORMAL)
		)).get();
	},

	async allocateReceiveEmail(c, provider, domain) {
		for (let i = 0; i < 10; i++) {
			const candidate = forwardUtils.buildReceiveEmail(provider, forwardUtils.randomToken(), domain);
			const exist = await accountService.selectByEmailIncludeDel(c, candidate);
			if (!exist) {
				return candidate;
			}
		}
		throw new BizError(t('forwardSourceAddressFail'));
	},

	async resolveDomain(c, params, roleRow, userRow) {
		const domainList = (c.env.domain || []).map(item => String(item || '').toLowerCase());
		let domain = normalizeDomain(params.domain);

		if (!domain) {
			const avail = parseDomainList(roleRow?.availDomain);
			domain = avail.find(item => domainList.includes(item)) || domainList[0] || '';
		}

		if (!domain || !domainList.includes(domain)) {
			throw new BizError(t('notExistDomain'));
		}

		if (userRow && c.env.admin !== userRow.email) {
			if (!roleService.hasAvailDomainPerm(roleRow?.availDomain || '', `probe@${domain}`)) {
				throw new BizError(t('noDomainPermAdd'), 403);
			}
		}

		return domain;
	},

	async resolveAutoLabelId(c, value, userId) {
		const labelId = Number(value) || 0;
		if (!labelId) {
			return 0;
		}

		const row = await orm(c).select({ labelId: label.labelId }).from(label).where(and(
			eq(label.labelId, labelId),
			eq(label.userId, userId),
			eq(label.type, 0)
		)).get();

		if (!row) {
			throw new BizError(t('forwardSourceLabelInvalid'));
		}
		return labelId;
	},

	// 默认回信账号必须是当前用户自己的普通发件账号，代收通道自身不可作为发件人。
	async resolveReplyAccountId(c, value, userId) {
		const accountId = Number(value) || 0;
		if (!accountId) {
			return 0;
		}

		const row = await orm(c).select({ accountId: account.accountId }).from(account).where(and(
			eq(account.accountId, accountId),
			eq(account.userId, userId),
			eq(account.isDel, isDel.NORMAL),
			eq(account.kind, accountConst.kind.NORMAL)
		)).get();

		if (!row) {
			throw new BizError(t('forwardSourceReplyAccountInvalid'));
		}
		return accountId;
	},

	async nextSort(c, userId) {
		const row = await orm(c).select({ sort: forwardSource.sort }).from(forwardSource)
			.where(and(eq(forwardSource.userId, userId)))
			.orderBy(sql`${forwardSource.sort} DESC`, sql`${forwardSource.sourceId} DESC`)
			.limit(1)
			.get();
		return Number(row?.sort || 0) + 1;
	},

	async create(c, params, userId) {
		const userRow = await userService.selectById(c, userId);
		if (!userRow) {
			throw new BizError(t('isDelUser'), 403);
		}

		const roleRow = await roleService.selectById(c, userRow.type);

		const sourceEmail = String(params.sourceEmail || '').trim();
		if (sourceEmail && !verifyUtils.isEmail(sourceEmail)) {
			throw new BizError(t('forwardSourceEmailInvalid'));
		}

		const provider = forwardUtils.normalizeProvider(params.provider) || forwardUtils.guessProvider(sourceEmail);
		if (!provider) {
			throw new BizError(t('forwardSourceProviderInvalid'));
		}

		const total = await this.countUserForwardSource(c, userId);
		if (total >= maxForwardSource(c.env)) {
			throw new BizError(t('forwardSourceLimit'), 403);
		}

		const domain = await this.resolveDomain(c, params, roleRow, userRow);
		const autoLabelId = await this.resolveAutoLabelId(c, params.autoLabelId, userId);
		const replyAccountId = await this.resolveReplyAccountId(c, params.replyAccountId, userId);

		const displayName = String(params.displayName || '').trim().slice(0, MAX_DISPLAY_NAME)
			|| forwardUtils.providerLabel(provider);

		const receiveEmail = await this.allocateReceiveEmail(c, provider, domain);

		const accountRow = await orm(c).insert(account).values({
			email: receiveEmail,
			userId,
			name: displayName,
			kind: accountConst.kind.FORWARD
		}).returning().get();

		try {
			const sourceRow = await orm(c).insert(forwardSource).values({
				userId,
				accountId: accountRow.accountId,
				provider,
				displayName,
				sourceEmail,
				receiveEmail,
				color: normalizeColor(params.color) || forwardUtils.providerColor(provider),
				status: forwardSourceConst.status.PENDING,
				autoLabelId,
				replyAccountId,
				strictMatch: forwardSourceConst.strictMatch.CLOSE,
				sort: await this.nextSort(c, userId)
			}).returning().get();

			return this.toDto(sourceRow);
		} catch (e) {
			// account.email 有唯一索引：元数据写失败时必须回滚占用的地址，避免留下裸账号。
			await orm(c).delete(account).where(eq(account.accountId, accountRow.accountId)).run();
			throw e;
		}
	},

	async update(c, params, userId) {
		const source = await this.selectOwn(c, params.sourceId, userId);
		const patch = {};
		let accountName = null;

		// 先完成所有校验再落库，避免某一步非法时已经把 account.name 改掉。
		if (params.displayName !== undefined) {
			accountName = String(params.displayName || '').trim().slice(0, MAX_DISPLAY_NAME);
			patch.displayName = accountName;
		}

		if (params.sourceEmail !== undefined) {
			const sourceEmail = String(params.sourceEmail || '').trim();
			if (sourceEmail && !verifyUtils.isEmail(sourceEmail)) {
				throw new BizError(t('forwardSourceEmailInvalid'));
			}
			patch.sourceEmail = sourceEmail;
		}

		if (params.color !== undefined) {
			const color = normalizeColor(params.color);
			if (color) {
				patch.color = color;
			}
		}

		if (params.status !== undefined) {
			const status = normalizeStatus(params.status);
			if (!status) {
				throw new BizError(t('notExistData'));
			}
			patch.status = status;
		}

		if (params.autoLabelId !== undefined) {
			patch.autoLabelId = await this.resolveAutoLabelId(c, params.autoLabelId, userId);
		}

		if (params.replyAccountId !== undefined) {
			patch.replyAccountId = await this.resolveReplyAccountId(c, params.replyAccountId, userId);
		}

		if (params.strictMatch !== undefined) {
			patch.strictMatch = Number(params.strictMatch) === forwardSourceConst.strictMatch.OPEN
				? forwardSourceConst.strictMatch.OPEN
				: forwardSourceConst.strictMatch.CLOSE;
		}

		if (params.sort !== undefined) {
			const sort = Number(params.sort);
			if (Number.isInteger(sort)) {
				patch.sort = sort;
			}
		}

		if (Object.keys(patch).length === 0) {
			return this.toDto(source);
		}

		if (accountName !== null) {
			await orm(c).update(account).set({ name: accountName }).where(and(
				eq(account.accountId, source.accountId),
				eq(account.userId, userId)
			)).run();
		}

		patch.updateTime = sql`CURRENT_TIMESTAMP`;

		const updated = await orm(c).update(forwardSource).set(patch).where(and(
			eq(forwardSource.sourceId, source.sourceId),
			eq(forwardSource.userId, userId)
		)).returning().get();

		return this.toDto(updated);
	},

	// 一键熔断：换新地址，status 回到 pending；历史邮件因为绑定 account_id 全部保留。
	async resetAddress(c, params, userId) {
		const source = await this.selectOwn(c, params.sourceId, userId);

		const domainList = (c.env.domain || []).map(item => String(item || '').toLowerCase());
		const domain = normalizeDomain(params.domain)
			|| emailUtils.getDomain(source.receiveEmail).toLowerCase()
			|| domainList[0];

		if (!domain || !domainList.includes(domain)) {
			throw new BizError(t('notExistDomain'));
		}

		const receiveEmail = await this.allocateReceiveEmail(c, source.provider, domain);

		// account.email 与 forward_source.receive_email 必须同时生效，否则收信会落到错误来源。
		await c.env.db.batch([
			c.env.db.prepare('UPDATE account SET email = ? WHERE account_id = ? AND user_id = ?')
				.bind(receiveEmail, source.accountId, userId),
			c.env.db.prepare(`UPDATE forward_source
				SET receive_email = ?, verify_email_id = 0, status = ?, update_time = CURRENT_TIMESTAMP
				WHERE source_id = ? AND user_id = ?`)
				.bind(receiveEmail, forwardSourceConst.status.PENDING, source.sourceId, userId)
		]);

		return {
			sourceId: source.sourceId,
			receiveEmail,
			status: forwardSourceConst.status.PENDING
		};
	},

	async markActive(c, params, userId) {
		const source = await this.selectOwn(c, params.sourceId, userId);

		const updated = await orm(c).update(forwardSource).set({
			status: forwardSourceConst.status.ACTIVE,
			updateTime: sql`CURRENT_TIMESTAMP`
		}).where(and(
			eq(forwardSource.sourceId, source.sourceId),
			eq(forwardSource.userId, userId)
		)).returning().get();

		return { sourceId: updated.sourceId, status: updated.status };
	},

	// deleteEmails=0 仅停用并保留历史邮件（account 行保留，邮件仍可在合并收件箱查看）。
	async remove(c, params, userId) {
		const source = await this.selectOwn(c, params.sourceId, userId);
		const deleteEmails = Number(params.deleteEmails) === 1;
		const { syncDelete } = await settingService.query(c);

		if (deleteEmails) {
			if (syncDelete === settingConst.syncDelete.OPEN) {
				await emailService.physicsDeleteByAccountId(c, source.accountId);
			} else {
				await orm(c).update(email).set({
					isDel: isDel.DELETE,
					deleteTime: dayjs().format('YYYY-MM-DD HH:mm:ss')
				}).where(and(
					eq(email.userId, userId),
					eq(email.accountId, source.accountId)
				)).run();
			}

			await orm(c).update(account).set({ isDel: isDel.DELETE }).where(and(
				eq(account.accountId, source.accountId),
				eq(account.userId, userId)
			)).run();
		}

		await orm(c).update(forwardSource).set({
			isDel: isDel.DELETE,
			updateTime: sql`CURRENT_TIMESTAMP`
		}).where(and(
			eq(forwardSource.sourceId, source.sourceId),
			eq(forwardSource.userId, userId)
		)).run();
	},

	// 收信成功后统一更新统计、验证状态。
	async afterReceive(c, source, { emailRow, verification }) {
		const patch = {
			receivedCount: sql`${forwardSource.receivedCount} + 1`,
			lastReceivedAt: dayjs().format('YYYY-MM-DD HH:mm:ss'),
			updateTime: sql`CURRENT_TIMESTAMP`
		};

		if (verification) {
			patch.verifyEmailId = Number(emailRow?.emailId || 0);
		} else if (source.status === forwardSourceConst.status.PENDING) {
			// 收到首封常规业务邮件即说明外部转发已经生效。
			patch.status = forwardSourceConst.status.ACTIVE;
		}

		return orm(c).update(forwardSource).set(patch).where(eq(forwardSource.sourceId, source.sourceId)).returning().get();
	},

	// 可选：代收邮件自动挂载标签。失败不影响收信主流程。
	async attachAutoLabel(c, source, emailRow) {
		const labelId = Number(source?.autoLabelId || 0);
		if (!labelId || !emailRow?.emailId) {
			return;
		}

		try {
			const row = await orm(c).select({ labelId: label.labelId }).from(label).where(and(
				eq(label.labelId, labelId),
				eq(label.userId, source.userId),
				eq(label.type, 0)
			)).get();

			if (!row) {
				return;
			}

			await orm(c).insert(emailLabel).values({
				userId: source.userId,
				emailId: emailRow.emailId,
				labelId
			}).onConflictDoNothing().run();
		} catch (e) {
			console.error('代收邮件自动打标签失败:', e);
		}
	},

	async physicsDeleteByAccountId(c, accountId) {
		await orm(c).delete(forwardSource).where(eq(forwardSource.accountId, accountId)).run();
	},

	async physicsDeleteByUserIds(c, userIds) {
		const ids = (userIds || []).map(Number).filter(id => Number.isInteger(id) && id > 0);
		if (ids.length === 0) {
			return;
		}
		await orm(c).delete(forwardSource).where(inArray(forwardSource.userId, ids)).run();
	}
};

export default forwardSourceService;
