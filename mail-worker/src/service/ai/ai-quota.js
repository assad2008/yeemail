import BizError from '../../error/biz-error';
import { t } from '../../i18n/i18n';
import roleService from '../role-service';

const DEFAULT_ACTIVE_LIMIT = 50;
const DEFAULT_INBOUND_LIMIT = 200;

function dayKey(date = new Date()) {
	return date.toISOString().slice(0, 10);
}

const QUOTA_COLUMNS = ['active_count', 'inbound_count'];

// 单行原子抢占：INSERT 保证存在，UPDATE ... WHERE count < limit 保证不超发。
// D1 的 run() 不返回结果行，这里统一用 first() 拿 RETURNING。
async function tryIncrement(c, userId, day, column, limit) {
	if (!QUOTA_COLUMNS.includes(column)) {
		throw new Error('invalid_quota_column');
	}
	await c.env.db.prepare(
		`INSERT INTO ai_quota_daily (user_id, day, active_count, inbound_count)
		 VALUES (?1, ?2, 0, 0)
		 ON CONFLICT(user_id, day) DO NOTHING`
	).bind(userId, day).run();

	const row = await c.env.db.prepare(
		`UPDATE ai_quota_daily
		 SET ${column} = ${column} + 1, update_time = CURRENT_TIMESTAMP
		 WHERE user_id = ?1 AND day = ?2 AND ${column} < ?3
		 RETURNING ${column}`
	).bind(userId, day, limit).first();

	return row != null;
}

async function decrement(c, userId, day, column) {
	await c.env.db.prepare(
		`UPDATE ai_quota_daily
		 SET ${column} = MAX(${column} - 1, 0), update_time = CURRENT_TIMESTAMP
		 WHERE user_id = ?1 AND day = ?2 AND ${column} > 0`
	).bind(userId, day).run();
}

const aiQuota = {
	dayKey,

	async roleLimits(c, userId) {
		try {
			const roleRow = await roleService.selectByUserId(c, userId);
			return {
				active: Number.isFinite(Number(roleRow?.aiDailyLimit)) ? Number(roleRow.aiDailyLimit) : DEFAULT_ACTIVE_LIMIT,
				inbound: Number.isFinite(Number(roleRow?.aiInboundLimit)) ? Number(roleRow.aiInboundLimit) : DEFAULT_INBOUND_LIMIT
			};
		} catch (e) {
			// 未执行 /init 的旧库没有新列，按默认额度继续，不影响收信。
			console.warn('read role ai limit failed:', e.message);
			return { active: DEFAULT_ACTIVE_LIMIT, inbound: DEFAULT_INBOUND_LIMIT };
		}
	},

	// -1 = 禁止，0 = 不限，>0 = 每日上限。
	async consumeActive(c, userId, limit) {
		if (limit === -1) {
			throw new BizError(t('aiDisabled'), 429);
		}
		if (limit === 0) {
			return true;
		}
		const ok = await tryIncrement(c, userId, dayKey(), 'active_count', limit);
		if (!ok) {
			throw new BizError(t('aiQuotaLimit'), 429);
		}
		return true;
	},

	async refundActive(c, userId) {
		await decrement(c, userId, dayKey(), 'active_count');
	},

	// 入站：先占全站额度，再占用户额度；用户额度失败要把全站额度退回去。
	async consumeInbound(c, { userId, userLimit, globalLimit }) {
		if (userLimit === -1) {
			return false;
		}
		const day = dayKey();
		let globalTaken = false;

		if (globalLimit > 0) {
			const ok = await tryIncrement(c, 0, day, 'inbound_count', globalLimit);
			if (!ok) {
				return false;
			}
			globalTaken = true;
		}

		if (userLimit > 0) {
			const ok = await tryIncrement(c, userId, day, 'inbound_count', userLimit);
			if (!ok) {
				if (globalTaken) {
					await decrement(c, 0, day, 'inbound_count');
				}
				return false;
			}
		}

		return true;
	},

	async refundInbound(c, { userId, globalLimit }) {
		const day = dayKey();
		if (globalLimit > 0) {
			await decrement(c, 0, day, 'inbound_count');
		}
		if (userId) {
			await decrement(c, userId, day, 'inbound_count');
		}
	},

	async usageSnapshot(c, userId) {
		const day = dayKey();
		const row = await c.env.db.prepare(
			`SELECT active_count, inbound_count FROM ai_quota_daily WHERE user_id = ?1 AND day = ?2`
		).bind(userId, day).first();
		return {
			day,
			activeUsed: Number(row?.active_count || 0),
			inboundUsed: Number(row?.inbound_count || 0)
		};
	}
};

export default aiQuota;
