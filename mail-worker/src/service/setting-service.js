import KvConst from '../const/kv-const';
import setting from '../entity/setting';
import orm from '../entity/orm';
import { getTableColumns } from 'drizzle-orm';
import {settingConst, verifyRecordType} from '../const/entity-const';
import fileUtils from '../utils/file-utils';
import r2Service from './r2-service';
import constant from '../const/constant';
import BizError from '../error/biz-error';
import {t} from '../i18n/i18n'
import verifyRecordService from './verify-record-service';
import userContext from '../security/user-context';
import { assertSafeBaseUrl, assertSafeOutboundUrl } from './ai/ai-url';
import { sanitizeRichText, stripTags } from '../utils/html-sanitizer';

// get() 会把这些字段打码后返回；set() 收到打码值时应忽略，避免覆盖真实密钥。
const MASKED_VALUE = '******';
const SECRET_FIELDS = [
	'secretKey',
	's3AccessKey',
	's3SecretKey',
	'tgBotToken',
	'githubClientSecret',
	'googleClientSecret',
	'webhookSecret',
	'aiApiKey'
];

// 只接受 setting 表真实存在的列：前端会把 get() 的结果整包带回来
//（hasR2、storageType、regVerifyOpen 等派生字段不是列），
// 同时挡住构造字段名的批量赋值。
const WRITABLE_FIELDS = new Set(Object.keys(getTableColumns(setting)));

const MAX_WEBHOOK_RETRY = 5;

const settingService = {

	async refresh(c) {
		const settingRow = await orm(c).select().from(setting).get();
		settingRow.resendTokens = JSON.parse(settingRow.resendTokens);
		settingRow.r2Domain = '';
		c.set('setting', settingRow);
		await c.env.kv.put(KvConst.SETTING, JSON.stringify(settingRow));
	},

	async query(c) {

		if (c.get?.('setting')) {
			return c.get('setting')
		}

		const setting = await c.env.kv.get(KvConst.SETTING, { type: 'json' });

		if (!setting) {
			throw new BizError('数据库未初始化 Database not initialized.');
		}

		let domainList = c.env.domain;

		if (typeof domainList === 'string') {
			try {
				domainList = JSON.parse(domainList)
			} catch (error) {
				throw new BizError(t('notJsonDomain'));
			}
		}

		if (!c.env.domain) {
			throw new BizError(t('noDomainVariable'));
		}

		domainList = domainList.map(item => '@' + item);
		setting.domainList = domainList;

		let projectLink = c.env.project_link;
		if (typeof projectLink === 'string' && projectLink === 'false') {
			projectLink = false
		} else if (projectLink === false) {
			projectLink = false
		} else {
			projectLink = true
		}

		setting.projectLink = projectLink;
		setting.loginVerify ??= settingConst.loginVerify.CLOSE;
		setting.loginVerifyCount ??= 1;

		setting.emailPrefixFilter = setting.emailPrefixFilter.split(",").filter(Boolean);
		setting.autoRefresh = Number(setting.autoRefresh) === 1 ? 1 : 2; // 1 关闭，2 开启

		c.set?.('setting', setting);
		return setting;
	},

	async get(c) {

		const current = await this.query(c);
		// 打码只改副本：query() 返回的就是 c.get('setting') 缓存的同一个对象。
		const settingRow = { ...current, resendTokens: { ...(current.resendTokens || {}) } };
		const recordList = await verifyRecordService.selectListByIP(c);

		settingRow.secretKey = settingRow.secretKey ? `${settingRow.secretKey.slice(0, 6)}******` : null;

		Object.keys(settingRow.resendTokens).forEach(key => {
			settingRow.resendTokens[key] = `${settingRow.resendTokens[key].slice(0, 12)}******`;
		});

		settingRow.s3AccessKey = settingRow.s3AccessKey ? `${settingRow.s3AccessKey.slice(0, 12)}******` : null;
		settingRow.s3SecretKey = settingRow.s3SecretKey ? `${settingRow.s3SecretKey.slice(0, 12)}******` : null;
		settingRow.tgBotToken = settingRow.tgBotToken ? `${settingRow.tgBotToken.slice(0, 20)}******` : null;
		settingRow.githubClientSecret = settingRow.githubClientSecret ? `${settingRow.githubClientSecret.slice(0, 6)}******` : null;
		settingRow.googleClientSecret = settingRow.googleClientSecret ? `${settingRow.googleClientSecret.slice(0, 6)}******` : null;
		settingRow.webhookSecret = settingRow.webhookSecret ? `${settingRow.webhookSecret.slice(0, 6)}******` : null;
		settingRow.aiApiKey = settingRow.aiApiKey ? `${settingRow.aiApiKey.slice(0, 6)}******` : null;
		settingRow.hasAiBinding = Boolean(c.env.ai && typeof c.env.ai.run === 'function');
		settingRow.hasR2 = !!c.env.r2
		settingRow.hasCfEmail = !!c.env.email

		let regVerifyOpen = false
		let addVerifyOpen = false
		let loginVerifyOpen = false

		recordList.forEach(row => {
			if (row.type === verifyRecordType.REG) {
				regVerifyOpen = row.count >= settingRow.regVerifyCount
			}
			if (row.type === verifyRecordType.ADD) {
				addVerifyOpen = row.count >= settingRow.addVerifyCount
			}
			if (row.type === verifyRecordType.LOGIN) {
				loginVerifyOpen = row.count >= settingRow.loginVerifyCount
			}
		})

		settingRow.regVerifyOpen = regVerifyOpen
		settingRow.addVerifyOpen = addVerifyOpen
		settingRow.loginVerifyOpen = loginVerifyOpen

		settingRow.storageType = await r2Service.storageType(c);

		return settingRow;
	},

	async set(c, params) {
		if (!params || typeof params !== 'object' || Array.isArray(params)) {
			return;
		}

		const settingData = await this.query(c);

		// 先把非列字段剔掉，后续每一步都只处理白名单内的键。
		for (const key of Object.keys(params)) {
			if (!WRITABLE_FIELDS.has(key)) {
				delete params[key];
			}
		}

		// 前端可能把 get() 返回的脱敏值原样回传，绝不能把它写回数据库覆盖真密钥。
		for (const key of SECRET_FIELDS) {
			if (typeof params[key] === 'string' && params[key].includes(MASKED_VALUE)) {
				delete params[key];
			}
		}

		// 站点公告会渲染到所有用户的浏览器里，且与 Webmail 同源：只保留排版标签。
		if (params.noticeTitle !== undefined) {
			params.noticeTitle = stripTags(params.noticeTitle, { maxLength: 120 });
		}

		if (params.noticeContent !== undefined) {
			params.noticeContent = sanitizeRichText(params.noticeContent, { maxLength: 4000 });
		}

		let resendTokens = { ...settingData.resendTokens };
		const incomingTokens = params.resendTokens || {};

		Object.keys(incomingTokens).forEach(domain => {
			const token = incomingTokens[domain];
			if (typeof token === 'string' && token.includes(MASKED_VALUE)) {
				return;
			}
			resendTokens[domain] = token;
		});

		Object.keys(resendTokens).forEach(domain => {
			if (!resendTokens[domain]) delete resendTokens[domain];
		});

		if (Array.isArray(params.emailPrefixFilter)) {
			params.emailPrefixFilter = params.emailPrefixFilter + '';
		}

		if (Array.isArray(params.aiCodeFilter)) {
			params.aiCodeFilter = params.aiCodeFilter + '';
		}

		if (params.aiProvider !== undefined) {
			params.aiProvider = params.aiProvider === 'openai' ? 'openai' : 'workers_ai';
		}

		// 兼容接口地址只允许 https 公网域名，保存时就拒绝，而不是等请求时才报错。
		if (params.aiBaseUrl !== undefined) {
			const baseUrl = String(params.aiBaseUrl || '').trim();
			if (baseUrl) {
				try {
					params.aiBaseUrl = assertSafeBaseUrl(baseUrl);
				} catch (e) {
					throw new BizError(t(e.message === 'ai_base_url_insecure' ? 'aiBaseUrlInsecure' : 'aiBaseUrlInvalid'));
				}
			} else {
				params.aiBaseUrl = '';
			}
		}

		for (const key of ['aiFastModel', 'aiSmartModel']) {
			if (params[key] !== undefined) {
				params[key] = String(params[key] || '').trim().slice(0, 120);
			}
		}

		// 0 = 开启，其余一律按关闭处理，避免前端传字符串把开关写反。
		if (params.aiInboundSwitch !== undefined) {
			params.aiInboundSwitch = Number(params.aiInboundSwitch) === 0 ? 0 : 1;
		}

		if (params.aiExcludeDomains !== undefined) {
			const list = String(params.aiExcludeDomains || '')
				.split(',')
				.map(item => item.trim().toLowerCase())
				.filter(Boolean)
				.slice(0, 200);
			params.aiExcludeDomains = list.join(',');
		}

		if (params.aiInboundDailyLimit !== undefined) {
			const limit = Number(params.aiInboundDailyLimit);
			params.aiInboundDailyLimit = Number.isFinite(limit)
				? Math.min(Math.max(Math.trunc(limit), 0), 100000)
				: 300;
		}

		if (params.aiDigestSwitch !== undefined) {
			params.aiDigestSwitch = Number(params.aiDigestSwitch) === 0 ? 0 : 1;
		}

		if (params.aiDigestHour !== undefined) {
			const hour = Number(params.aiDigestHour);
			params.aiDigestHour = Number.isFinite(hour) ? Math.min(Math.max(Math.trunc(hour), 0), 23) : 8;
		}

		if (params.aiSemanticSwitch !== undefined) {
			params.aiSemanticSwitch = Number(params.aiSemanticSwitch) === 0 ? 0 : 1;
		}

		// Webhook 与 S3 Endpoint 都是 Worker 会主动发请求的地址：
		// 必须限定为 https 公网主机，否则后台可把它指向内网/元数据地址，或让密钥明文外发。
		if (params.webhookUrl !== undefined) {
			params.webhookUrl = this.safeOutboundUrl(params.webhookUrl);
		}

		if (params.endpoint !== undefined) {
			params.endpoint = this.safeOutboundUrl(params.endpoint);
		}

		if (params.webhookRetry !== undefined) {
			const retry = Number(params.webhookRetry);
			params.webhookRetry = Number.isFinite(retry)
				? Math.min(Math.max(Math.trunc(retry), 0), MAX_WEBHOOK_RETRY)
				: 0;
		}

		params.resendTokens = JSON.stringify(resendTokens);

		if (params.autoRefresh !== undefined) {
			params.autoRefresh = Number(params.autoRefresh) === 1 ? 1 : 2;
		}

		if (params.loginVerifyCount !== undefined && (!Number.isSafeInteger(params.loginVerifyCount) || params.loginVerifyCount < 1)) {
			params.loginVerifyCount = 1;
		}

		await orm(c).update(setting).set({ ...params }).returning().get();
		await this.refresh(c);
	},

	// 后台可配、Worker 会主动请求的地址统一走这里做校验（空值表示关闭）。
	// 允许省略协议（与旧版 toOssDomain 行为一致），但显式写 http:// 会被拒绝。
	safeOutboundUrl(raw) {
		let value = String(raw ?? '').trim();

		if (!value) {
			return '';
		}

		if (!/^[a-z][a-z0-9+.-]*:/i.test(value)) {
			value = `https://${value}`;
		}

		try {
			return assertSafeOutboundUrl(value);
		} catch (e) {
			throw new BizError(t(e.message === 'outbound_url_insecure' ? 'outboundUrlInsecure' : 'outboundUrlInvalid'));
		}
	},

	async deleteBackground(c) {

		const { background } = await this.query(c);
		if (!background) return

		if (background.startsWith('http')) {
			await orm(c).update(setting).set({ background: '' }).run();
			await this.refresh(c)
			return;
		}

		if (background) {
			await r2Service.delete(c,background)
			await orm(c).update(setting).set({ background: '' }).run();
			await this.refresh(c)
		}
	},

	async setBackground(c, params) {

		let { background } = params

		await this.deleteBackground(c);

		if (background && !background.startsWith('http')) {

			const file = fileUtils.base64ToFile(background)

			const arrayBuffer = await file.arrayBuffer();
			background = constant.BACKGROUND_PREFIX + await fileUtils.getBuffHash(arrayBuffer) + fileUtils.getExtFileName(file.name);


			await r2Service.putObj(c, background, arrayBuffer, {
				contentType: file.type,
				cacheControl: `public, max-age=31536000, immutable`,
				contentDisposition: `inline; filename="${file.name}"`
			});

		}

		await orm(c).update(setting).set({ background }).run();
		await this.refresh(c);
		return background;
	},

	async deleteLogo(c) {

		const { logo } = await this.query(c);
		if (!logo) return;

		if (logo.startsWith('http')) {
			await orm(c).update(setting).set({ logo: '' }).run();
			await this.refresh(c);
			return;
		}

		await r2Service.delete(c, logo);
		await orm(c).update(setting).set({ logo: '' }).run();
		await this.refresh(c);
	},

	async setLogo(c, params) {

		let { logo } = params;

		await this.deleteLogo(c);

		if (logo && !logo.startsWith('http')) {

			const file = fileUtils.base64ToFile(logo);

			const arrayBuffer = await file.arrayBuffer();
			logo = constant.LOGO_PREFIX + await fileUtils.getBuffHash(arrayBuffer) + fileUtils.getExtFileName(file.name);

			await r2Service.putObj(c, logo, arrayBuffer, {
				contentType: file.type,
				cacheControl: `public, max-age=31536000, immutable`,
				contentDisposition: `inline; filename="${file.name}"`
			});
		}

		await orm(c).update(setting).set({ logo }).run();
		await this.refresh(c);
		return logo;
	},


	async setBlacklist(c, params) {
		const { blackSubject, blackContent, blackFrom  } = params
		await orm(c).update(setting).set({ blackSubject, blackContent, blackFrom }).run();
		await this.refresh(c);
		return this.get(c);
	},

	async websiteConfig(c) {

		const settingRow = await this.get(c);
		const token = await userContext.getToken(c);

		return {
			register: settingRow.register,
			title: settingRow.title,
			manyEmail: settingRow.manyEmail,
			addEmail: settingRow.addEmail,
			autoRefresh: settingRow.autoRefresh,
			addEmailVerify: settingRow.addEmailVerify,
			registerVerify: settingRow.registerVerify,
			loginVerify: settingRow.loginVerify,
			send: settingRow.send,
			r2Domain: settingRow.r2Domain,
			siteKey: settingRow.siteKey,
			logo: settingRow.logo,
			background: settingRow.background,
			loginOpacity: settingRow.loginOpacity,
			domainList: settingRow.loginDomain === 1 && !token ? [] : settingRow.domainList,
			regKey: settingRow.regKey,
			regVerifyOpen: settingRow.regVerifyOpen,
			addVerifyOpen: settingRow.addVerifyOpen,
			loginVerifyOpen: settingRow.loginVerifyOpen,
			syncDelete: settingRow.syncDelete,
			noticeTitle: settingRow.noticeTitle,
			// 输出侧再净化一次：修复前写入的历史数据可能带脚本。
			noticeContent: sanitizeRichText(settingRow.noticeContent, { maxLength: 4000 }),
			noticeType: settingRow.noticeType,
			noticeDuration: settingRow.noticeDuration,
			noticePosition: settingRow.noticePosition,
			noticeWidth: settingRow.noticeWidth,
			noticeOffset: settingRow.noticeOffset,
			notice: settingRow.notice,
			loginDomain: settingRow.loginDomain,
			githubClientId: settingRow.githubClientId,
			githubSwitch: settingRow.githubSwitch,
			googleClientId: settingRow.googleClientId,
			googleSwitch: settingRow.googleSwitch,
			minEmailPrefix: settingRow.minEmailPrefix,
			projectLink: settingRow.projectLink
		};
	},

};

export default settingService;
