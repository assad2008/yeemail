import BizError from '../error/biz-error';
import userService from './user-service';
import emailUtils from '../utils/email-utils';
import { isDel, settingConst, userConst } from '../const/entity-const';
import JwtUtils from '../utils/jwt-utils';
import { v4 as uuidv4 } from 'uuid';
import KvConst from '../const/kv-const';
import constant from '../const/constant';
import userContext from '../security/user-context';
import verifyUtils from '../utils/verify-utils';
import accountService from './account-service';
import settingService from './setting-service';
import saltHashUtils from '../utils/crypto-utils';
import cryptoUtils from '../utils/crypto-utils';
import turnstileService from './turnstile-service';
import roleService from './role-service';
import regKeyService from './reg-key-service';
import dayjs from 'dayjs';
import { toUtc } from '../utils/date-uitil';
import { t } from '../i18n/i18n.js';
import verifyRecordService from './verify-record-service';
import { closeUserSessions } from '../websocket/notify';
import { isAdminEmail } from '../utils/admin-utils';

// 同一个邮箱连续失败 10 次锁定 15 分钟；登录成功后计数清零。
const LOGIN_FAIL_LIMIT = 10;
const LOGIN_FAIL_TTL = 15 * 60;
// 邮箱不存在时也跑一次同参数的 PBKDF2，拉平「不存在 / 密码错误」的响应时间。
const DUMMY_SALT = 'cloud-mail/login/dummy-salt/v1';

const loginService = {

	async register(c, params, oauth = false) {

		const { email, password, token, code } = params;

		let { regKey, register, registerVerify, regVerifyCount, minEmailPrefix, emailPrefixFilter } = await settingService.query(c)

		if (oauth) {
			// 注册开关是站点策略，OAuth 建号也不能绕过——否则关掉注册照样能凭空造地址。
			// Turnstile 在 OAuth 回调里没有可挂载的控件，只豁免这一步（第三方本身就带了机器人防护）。
			registerVerify = settingConst.registerVerify.CLOSE;
		}

		if (register === settingConst.register.CLOSE) {
			throw new BizError(t('regDisabled'));
		}

		if (!verifyUtils.isEmail(email)) {
			throw new BizError(t('notEmail'));
		}

		// 超管身份按邮箱判定：允许注册这个地址等于允许抢注超管账号。
		if (isAdminEmail(c.env, email)) {
			throw new BizError(t('cannotRegAdminEmail'), 403);
		}

		if (emailUtils.getName(email).length < minEmailPrefix) {
			throw new BizError(t('minEmailPrefix', { msg: minEmailPrefix } ));
		}

		if (emailPrefixFilter.some(content => emailUtils.getName(email).includes(content)))  {
			throw new BizError(t('banEmailPrefix'));
		}

		if (emailUtils.getName(email).length > 64) {
			throw new BizError(t('emailLengthLimit'));
		}

		if (password.length > 30) {
			throw new BizError(t('pwdLengthLimit'));
		}

		if (password.length < 6) {
			throw new BizError(t('pwdMinLength'));
		}

		if (!c.env.domain.includes(emailUtils.getDomain(email))) {
			throw new BizError(t('notEmailDomain'));
		}

		let type = null;
		let regKeyId = 0

		if (regKey === settingConst.regKey.OPEN) {
			const result = await this.handleOpenRegKey(c, regKey, code)
			type = result?.type
			regKeyId = result?.regKeyId
		}

		if (regKey === settingConst.regKey.OPTIONAL) {
			const result = await this.handleOpenOptional(c, regKey, code)
			type = result?.type
			regKeyId = result?.regKeyId
		}

		const accountRow = await accountService.selectByEmailIncludeDel(c, email);

		if (accountRow && accountRow.isDel === isDel.DELETE) {
			throw new BizError(t('isDelUser'));
		}

		if (accountRow) {
			throw new BizError(t('isRegAccount'));
		}

		let defType = null

		if (!type) {
			const roleRow = await roleService.selectDefaultRole(c);
			defType = roleRow.roleId
		}


		const roleRow = await roleService.selectById(c, type || defType);

		if(!roleService.hasAvailDomainPerm(roleRow.availDomain, email)) {

			if (type) {
				throw new BizError(t('noDomainPermRegKey'),403)
			}

			if (defType) {
				throw new BizError(t('noDomainPermReg'),403)
			}

		}

		let regVerifyOpen = false

		if (registerVerify === settingConst.registerVerify.OPEN) {
			regVerifyOpen = true
			await turnstileService.verify(c,token)
		}

		if (registerVerify === settingConst.registerVerify.COUNT) {
			regVerifyOpen = await verifyRecordService.isOpenRegVerify(c, regVerifyCount);
			if (regVerifyOpen) {
				await turnstileService.verify(c,token)
			}
		}

		const { salt, hash } = await saltHashUtils.hashPassword(password);

		let consumedCode = null
		const usingRegKey = regKey !== settingConst.regKey.CLOSE && type

		if (usingRegKey && !await regKeyService.consumeCount(c, code)) {
			if (regKey === settingConst.regKey.OPEN) {
				throw new BizError(t('noRegKeyCount'))
			}
			type = null
			regKeyId = 0
			defType = await this.useDefaultRole(c, email)
		}

		if (usingRegKey && type) {
			consumedCode = code
		}

		let userId

		try {
			userId = await userService.insert(c, { email, regKeyId, password: hash, salt, type: type || defType });
			await accountService.insert(c, { userId: userId, email, name: emailUtils.getName(email) });
		} catch (error) {
			if (consumedCode) {
				await regKeyService.restoreCount(c, consumedCode)
			}
			throw error
		}

		await userService.updateUserInfo(c, userId, true);

		if (registerVerify === settingConst.registerVerify.COUNT && !regVerifyOpen) {
			const row = await verifyRecordService.increaseRegCount(c);
			return {regVerifyOpen: row.count >= regVerifyCount}
		}

		return {regVerifyOpen}

	},

	async registerVerify() {

	},

	async handleOpenRegKey(c, regKey, code) {

		if (!code) {
			throw new BizError(t('emptyRegKey'));
		}

		const regKeyRow = await regKeyService.selectByCode(c, code);

		if (!regKeyRow) {
			throw new BizError(t('notExistRegKey'));
		}

		if (regKeyRow.count <= 0) {
			throw new BizError(t('noRegKeyCount'));
		}

		if (!toUtc(regKeyRow.expireTime).isAfter(toUtc())) {
			throw new BizError(t('regKeyExpire'));
		}

		return { type: regKeyRow.roleId, regKeyId: regKeyRow.regKeyId };
	},

	async useDefaultRole(c, email) {
		const defaultRole = await roleService.selectDefaultRole(c)
		if (!roleService.hasAvailDomainPerm(defaultRole.availDomain, email)) {
			throw new BizError(t('noDomainPermReg'), 403)
		}
		return defaultRole.roleId
	},

	async handleOpenOptional(c, regKey, code) {

		if (!code) {
			return null
		}

		const regKeyRow = await regKeyService.selectByCode(c, code);

		if (!regKeyRow) {
			return null
		}

		if (regKeyRow.count <= 0 || !toUtc(regKeyRow.expireTime).isAfter(toUtc())) {
			return null
		}

		return { type: regKeyRow.roleId, regKeyId: regKeyRow.regKeyId };
	},

	async login(c, params, noVerifyPwd = false) {

		const { email, password, token } = params;

		if ((!email || !password) && !noVerifyPwd) {
			throw new BizError(t('emailAndPwdEmpty'));
		}

		if (!noVerifyPwd) {
			const { loginVerify, loginVerifyCount = 1 } = await settingService.query(c);
			if (loginVerify === settingConst.loginVerify.OPEN ||
				(loginVerify === settingConst.loginVerify.COUNT && !await verifyRecordService.consumeLoginAttempt(c, loginVerifyCount))) {
				await turnstileService.verify(c, token);
			}
		}

		const failKey = this.loginFailKey(email);
		const passwordMode = !noVerifyPwd;

		// 按账号限速：默认配置下 /login 没有任何节流，可被在线爆破。
		// 计数放 KV（不引入 schema 变更），达到阈值后短暂锁定该邮箱的密码登录；
		// 验证码/OAuth 这类已由其它方式校验的登录不受影响。
		if (passwordMode) {
			const failed = Number(await c.env.kv.get(failKey)) || 0;

			if (failed >= LOGIN_FAIL_LIMIT) {
				throw new BizError(t('loginTooManyAttempts'), 429);
			}
		}

		const userRow = await userService.selectByEmailIncludeDel(c, email);

		if (!userRow) {
			// 用户不存在也要跑一次同等成本的哈希，避免用响应时间判断邮箱是否注册。
			// 错误文案与密码错误完全一致，防止账号枚举。
			if (passwordMode) {
				await this.burnPasswordCost(c, password);
				await this.recordLoginFailure(c, failKey);
			}

			throw new BizError(t('emailOrPwdError'));
		}

		// 先验密码再看账号状态：否则「已删除/已封禁」会提前暴露邮箱是否存在。
		if (passwordMode && !await cryptoUtils.verifyPassword(password, userRow.salt, userRow.password)) {
			await this.recordLoginFailure(c, failKey);
			throw new BizError(t('emailOrPwdError'));
		}

		if (userRow.isDel === isDel.DELETE) {
			throw new BizError(t('isDelUser'));
		}

		if (userRow.status === userConst.status.BAN) {
			throw new BizError(t('isBanUser'));
		}

		if (passwordMode) {
			await c.env.kv.delete(failKey).catch(() => {});
		}

		// 旧版单次 SHA-256 在登录成功后平滑升级为 PBKDF2，无需用户改密。
		// 升级失败不影响本次登录，下次登录会再次尝试。
		if (!noVerifyPwd && cryptoUtils.needsRehash(userRow.password)) {
			try {
				const { salt, hash } = await cryptoUtils.hashPassword(password);
				await userService.updatePassword(c, userRow.userId, hash, salt);
			} catch (e) {
				console.error('密码哈希升级失败', e);
			}
		}

		const uuid = uuidv4();
		// 会话必须有绝对过期：KV 里的 auth-uid 会因任意设备的访问被反复续期，
		// 只靠它的话被盗 token 可以一直活着。这里把 TOKEN_EXPIRE 同时写进 JWT 的 exp。
		const jwt = await JwtUtils.generateToken(
			c,
			{ userId: userRow.userId, token: uuid, gen: constant.AUTH_GEN },
			constant.TOKEN_EXPIRE
		);

		let authInfo = await c.env.kv.get(KvConst.AUTH_INFO + userRow.userId, { type: 'json' });

		if (authInfo && (authInfo.user.email === userRow.email)) {

			if (authInfo.tokens.length > 10) {
				authInfo.tokens.shift();
			}

			authInfo.tokens.push(uuid);

		} else {

			authInfo = {
				tokens: [],
				user: userRow,
				refreshTime: dayjs().toISOString()
			};

			authInfo.tokens.push(uuid);

		}

		await userService.updateUserInfo(c, userRow.userId);

		await c.env.kv.put(KvConst.AUTH_INFO + userRow.userId, JSON.stringify(authInfo), { expirationTtl: constant.TOKEN_EXPIRE });
		return jwt;
	},

	// ---- 登录失败节流 ----

	loginFailKey(email) {
		// KV 键最长 512 字节：邮箱长度先钳位，避免超长输入把 get/put 打成异常。
		const key = String(email || '').trim().toLowerCase().slice(0, 320);
		return KvConst.LOGIN_FAIL + key;
	},

	// 只用于拉平耗时；失败不影响主流程。
	async burnPasswordCost(c, password) {
		try {
			await cryptoUtils.genHashPassword(String(password ?? ''), DUMMY_SALT);
		} catch (e) {
			console.warn('dummy password hash failed:', e?.message);
		}
	},

	async recordLoginFailure(c, failKey) {
		try {
			const current = Number(await c.env.kv.get(failKey)) || 0;
			await c.env.kv.put(failKey, String(current + 1), { expirationTtl: LOGIN_FAIL_TTL });
		} catch (e) {
			console.warn('login failure counter write failed:', e?.message);
		}
	},

	async logout(c, userId) {
		const token = await userContext.getToken(c);

		// 登出即断开实时连接，避免失效会话还能收到新邮件推送。
		await closeUserSessions(c.env, userId).catch(() => {});

		const authInfo = await c.env.kv.get(KvConst.AUTH_INFO + userId, { type: 'json' });

		if (!authInfo || !Array.isArray(authInfo.tokens)) {
			return;
		}

		const index = authInfo.tokens.findIndex(item => item === token);

		// 找不到 token 时不能 splice(-1, 1)，否则会误踢掉最后一台已登录设备。
		if (index < 0) {
			return;
		}

		authInfo.tokens.splice(index, 1);
		await c.env.kv.put(KvConst.AUTH_INFO + userId, JSON.stringify(authInfo), { expirationTtl: constant.TOKEN_EXPIRE });
	}

};

export default loginService;
