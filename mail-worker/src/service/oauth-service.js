import BizError from "../error/biz-error";
import orm from "../entity/orm";
import {oauth} from "../entity/oauth";
import { and, eq, inArray, sql } from 'drizzle-orm';
import userService from "./user-service";
import loginService from "./login-service";
import cryptoUtils from "../utils/crypto-utils";
import settingService from "./setting-service";
import jwtUtils from "../utils/jwt-utils";
import {t} from '../i18n/i18n';

// 绑定凭证：由后端在 OAuth 回调里签发，客户端无法伪造，也无法自选 oauthUserId。
const BIND_TOKEN_GEN = 'oauth-bind';
const BIND_TOKEN_TTL = 10 * 60;

// OAuth state：后端签发、10 分钟有效的一次性登录状态凭证。
// 前端在跳转授权前取一次并存入 sessionStorage，回调时比对后再提交给后端验签，
// 这样攻击者截获的 code 无法被塞进受害者浏览器完成登录（登录 CSRF）。
const OAUTH_STATE_GEN = 'oauth-state';
const OAUTH_STATE_TTL = 10 * 60;

const oauthService = {

	async issueState(c) {
		const nonce = crypto.randomUUID();
		const state = await jwtUtils.generateToken(c, { gen: OAUTH_STATE_GEN, nonce }, OAUTH_STATE_TTL);

		return { state };
	},

	async assertState(c, state) {
		const payload = await jwtUtils.verifyToken(c, String(state || ''));

		if (!payload || payload.gen !== OAUTH_STATE_GEN || !payload.nonce) {
			throw new BizError(t('oauthStateInvalid'), 400);
		}

		return payload;
	},

	// 未绑定的 OAuth 账号在登录接口先拿到短期 bindToken，再凭它注册并绑定邮箱。
	async bindUser(c, params) {

		const { email, bindToken, code } = params;

		const payload = await jwtUtils.verifyToken(c, String(bindToken || ''));
		if (!payload || payload.gen !== BIND_TOKEN_GEN || !payload.oauthUserId) {
			throw new BizError(t('oauthBindInvalid'), 401);
		}

		const platform = payload.platform ? String(payload.platform) : '';
		const oauthRow = await this.getById(c, String(payload.oauthUserId), platform);

		if (!oauthRow) {
			throw new BizError(t('oauthBindInvalid'), 401);
		}

		if (Number(oauthRow.userId) > 0) {
			throw new BizError('用户已绑定有邮箱');
		}

		// 绑定也要遵守对应平台的 OAuth 开关，开关关闭后不能再凭旧凭证建号。
		const setting = await settingService.query(c);
		this.assertEnabled(setting, platform === 'google' ? 'googleSwitch' : 'githubSwitch');

		await loginService.register(c, { email, password: cryptoUtils.genRandomPwd(), code }, true);

		const userRow = await userService.selectByEmail(c, email);
		if (!userRow) {
			throw new BizError(t('notExistData'));
		}

		// 只有仍未绑定的行才允许更新，避免并发下覆盖别人已完成的绑定。
		const updated = await orm(c)
			.update(oauth)
			.set({ userId: userRow.userId })
			.where(and(eq(oauth.oauthId, oauthRow.oauthId), eq(oauth.userId, 0)))
			.returning()
			.get();

		if (!updated) {
			throw new BizError(t('oauthBindInvalid'), 401);
		}

		const jwtToken = await loginService.login(c, { email, password: null }, true);

		return { userInfo: updated, token: jwtToken }
	},

	async githubLogin(c, params) {

		const { code, redirectUri, state } = params;

		await this.assertState(c, state);

		const setting = await settingService.query(c);
		this.assertEnabled(setting, 'githubSwitch');

		const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				"Accept": "application/json"
			},
			body: JSON.stringify({
				client_id: setting.githubClientId,
				client_secret: setting.githubClientSecret,
				code: code,
				redirect_uri: redirectUri
			})
		});

		if (!tokenRes.ok) {
			throw new BizError(tokenRes.statusText);
		}

		const token = await tokenRes.json();

		if (token.error) {
			throw new BizError(token.error_description || token.error);
		}

		const userRes = await fetch('https://api.github.com/user', {
			headers: {
				Authorization: 'Bearer ' + token.access_token,
				'User-Agent': 'cloud-mail'
			}
		});

		if (!userRes.ok) {
			throw new BizError(userRes.statusText);
		}

		const userInfo = await userRes.json();

		userInfo.oauthUserId = String(userInfo.id);
		userInfo.username = userInfo.login;
		userInfo.avatar = userInfo.avatar_url;
		userInfo.platform = 'github';

		return await this.saveAndLogin(c, userInfo);
	},

	async googleLogin(c, params) {

		const { code, redirectUri, state } = params;

		await this.assertState(c, state);

		const setting = await settingService.query(c);
		this.assertEnabled(setting, 'googleSwitch');

		const reqParams = new URLSearchParams()
		reqParams.append('client_id', setting.googleClientId)
		reqParams.append('client_secret', setting.googleClientSecret)
		reqParams.append('code', code)
		reqParams.append('redirect_uri', redirectUri)
		reqParams.append('grant_type', 'authorization_code')

		const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
			method: "POST",
			headers: { "Content-Type": "application/x-www-form-urlencoded" },
			body: reqParams.toString()
		});

		if (!tokenRes.ok) {
			throw new BizError(tokenRes.statusText);
		}

		const token = await tokenRes.json();

		const userRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
			headers: {
				Authorization: 'Bearer ' + token.access_token
			}
		});

		if (!userRes.ok) {
			throw new BizError(userRes.statusText);
		}

		const userInfo = await userRes.json();

		userInfo.oauthUserId = String(userInfo.sub);
		userInfo.username = userInfo.email;
		userInfo.name = userInfo.name;
		userInfo.avatar = userInfo.picture;
		userInfo.platform = 'google';

		return await this.saveAndLogin(c, userInfo);
	},

	async saveAndLogin(c, userInfo) {

		const oauthRow = await this.saveUser(c, userInfo);
		const userRow = await userService.selectByIdIncludeDel(c, oauthRow.userId);

		if (!userRow) {
			// 还没绑定邮箱：只下发短期绑定凭证，不能凭裸 oauthUserId 调 bindUser。
			const bindToken = await jwtUtils.generateToken(c, {
				gen: BIND_TOKEN_GEN,
				oauthUserId: String(oauthRow.oauthUserId),
				platform: userInfo.platform
			}, BIND_TOKEN_TTL);

			return { userInfo: oauthRow, token: null, bindToken };
		}

		const JwtToken = await loginService.login(c, { email: userRow.email, password: null }, true);
		return { userInfo: oauthRow, token: JwtToken };
	},

	async saveUser(c, userInfo) {

		const userInfoRow = await this.getById(c, userInfo.oauthUserId, userInfo.platform);

		if (!userInfoRow) {
			return await orm(c).insert(oauth).values(userInfo).returning().get();
		} else {
			return await orm(c).update(oauth).set(userInfo).where(eq(oauth.oauthId, userInfoRow.oauthId)).returning().get();
		}

	},

	assertEnabled(setting, switchKey) {
		if (setting[switchKey] !== 0) {
			throw new BizError(t('oauthDisabled'));
		}
	},

	// 同一 oauth_user_id 在不同平台可能重号，按 platform 隔离；兼容 platform 为 0 的历史行。
	async getById(c, oauthUserId, platform) {
		const id = String(oauthUserId ?? '');
		if (!id) {
			return null;
		}

		if (!platform) {
			return await orm(c).select().from(oauth).where(eq(oauth.oauthUserId, id)).get();
		}

		const matched = await orm(c).select().from(oauth)
			.where(and(eq(oauth.oauthUserId, id), eq(oauth.platform, String(platform))))
			.get();

		if (matched) {
			return matched;
		}

		return await orm(c).select().from(oauth)
			.where(and(eq(oauth.oauthUserId, id), eq(oauth.platform, 0)))
			.get();
	},

	async deleteByUserId(c, userId) {
		await this.deleteByUserIds(c, [userId]);
	},

	async deleteByUserIds(c, userIds) {
		await orm(c).delete(oauth).where(inArray(oauth.userId, userIds)).run();
	},

	//定时任务清除未绑定邮箱的oauth用户；留 1 小时缓冲，避免清掉正在绑定中的用户
	async clearNoBindOathUser(c) {
		await orm(c).delete(oauth).where(and(
			eq(oauth.userId, 0),
			sql`${oauth.createTime} < datetime('now', '-1 hour')`
		)).run();
	},

}

export default  oauthService
