import orm from '../entity/orm';
import perm from '../entity/perm';
import { eq, ne, and, asc, inArray } from 'drizzle-orm';
import rolePerm from '../entity/role-perm';
import user from '../entity/user';
import role from '../entity/role';
import { permConst } from '../const/entity-const';
import { t } from '../i18n/i18n'
import BizError from '../error/biz-error';
import { isAdminEmail } from '../utils/admin-utils';

// 取调用者并判断是否为超管。超管不受权限上界限制；没有调用者上下文时返回 null
//（仅服务层单测会出现这种调用，路由链路一定有 c.get）。
function callerOf(c) {
	if (typeof c?.get !== 'function') {
		return null;
	}

	const caller = c.get('user');

	if (!caller?.userId) {
		throw new BizError(t('authExpired'), 401);
	}

	return caller;
}

// 会跨越「本人数据」边界、能影响其他账号或全站配置的权限。
// 只有这些权限需要做上界比较：它们才是提权的目标。
// 用户级权限（发信/加邮箱/AI/删自己邮件）也纳入比较的话，
// 一个没有 ai:use 的旧管理员会在升级后突然无法给别人建号，属于误伤。
const PRIVILEGED_PREFIXES = ['user:', 'role:', 'setting:', 'all-email:', 'reg-key:', 'analysis:'];

function isPrivilegedKey(key) {
	const value = String(key || '');
	return PRIVILEGED_PREFIXES.some(prefix => value.startsWith(prefix));
}

const permService = {
	async tree(c) {
		const pList = await orm(c).select().from(perm).where(eq(perm.pid, 0)).orderBy(asc(perm.sort)).all();
		const cList = await orm(c).select().from(perm).where(ne(perm.pid, 0)).orderBy(asc(perm.sort)).all();

		cList.forEach(cItem => {
			cItem.name = t('perms.' + cItem.name)
		})

		pList.forEach(pItem => {
			pItem.name = t('perms.' + pItem.name)
			pItem.children = cList.filter(cItem => cItem.pid === pItem.permId)
		})
		return pList;
	},

	async userPermKeys(c, userId) {
		const userPerms = await orm(c).select({permKey: perm.permKey}).from(user)
			.leftJoin(role, eq(role.roleId,user.type))
			.rightJoin(rolePerm, eq(rolePerm.roleId,role.roleId))
			.leftJoin(perm, eq(rolePerm.permId,perm.permId))
			.where(and(eq(user.userId,userId),eq(perm.type,permConst.type.BUTTON)))
			.all();
		return userPerms.map(perm => perm.permKey);
	},

	// 某个角色实际生效的按钮权限键。
	async rolePermKeys(c, roleId) {
		const list = await orm(c).select({ permKey: perm.permKey }).from(rolePerm)
			.leftJoin(perm, eq(rolePerm.permId, perm.permId))
			.where(and(eq(rolePerm.roleId, roleId), eq(perm.type, permConst.type.BUTTON)))
			.all();
		return list.map(item => item.permKey).filter(Boolean);
	},

	// 权限上界：受管对象的角色不得含有调用者自己没有的权限。
	// 否则 user:add / role:add / role:set / reg-key:add / user:set-type 就等于超管。
	async assertRoleWithinCaller(c, roleId) {
		const caller = callerOf(c);

		if (!caller || isAdminEmail(c.env, caller.email)) {
			return;
		}

		const targetRoleId = Number(roleId);
		if (!Number.isInteger(targetRoleId) || targetRoleId <= 0) {
			throw new BizError(t('roleNotExist'), 403);
		}

		const callerKeys = new Set(await this.userPermKeys(c, caller.userId));
		const targetKeys = await this.rolePermKeys(c, targetRoleId);

		for (const key of targetKeys) {
			// 只比较管理类权限：那才是「换成这个身份就能多做的事」。
			if (isPrivilegedKey(key) && !callerKeys.has(key)) {
				throw new BizError(t('rolePermBeyondCaller'), 403);
			}
		}
	},

	// 直接校验一组 permId（角色编辑时传入）不超过调用者自身的权限集。
	async assertPermIdsWithinCaller(c, permIds) {
		const caller = callerOf(c);

		if (!caller || isAdminEmail(c.env, caller.email)) {
			return;
		}

		const ids = [...new Set((permIds || []).map(Number).filter(id => Number.isInteger(id) && id > 0))];
		if (ids.length === 0) {
			return;
		}

		const rows = await orm(c).select({ permKey: perm.permKey, type: perm.type }).from(perm)
			.where(inArray(perm.permId, ids)).all();
		const callerKeys = new Set(await this.userPermKeys(c, caller.userId));

		for (const row of rows) {
			// 编辑角色模板是「定义未来的授权」，这里按全量权限比较（类似 IAM 的最小授权原则）：
			// 不能把自己没有的权限写进任何一个角色。普通用户权限也一并受限。
			if (row.type === permConst.type.BUTTON && row.permKey && !callerKeys.has(row.permKey)) {
				throw new BizError(t('rolePermBeyondCaller'), 403);
			}
		}
	},

	// 受管用户（改密/封禁/删除/改角色）的角色权限不得高于调用者。
	async assertTargetUserWithinCaller(c, userId) {
		const caller = callerOf(c);

		if (!caller || isAdminEmail(c.env, caller.email)) {
			return;
		}

		const targetId = Number(userId);
		if (!Number.isInteger(targetId) || targetId <= 0) {
			return;
		}

		const targetUser = await orm(c).select({ type: user.type }).from(user)
			.where(eq(user.userId, targetId)).get();

		if (!targetUser) {
			return;
		}

		await this.assertRoleWithinCaller(c, targetUser.type);
	}
}

export default permService
