import { settingConst } from '../const/entity-const';
import { aiSwitchConst } from '../const/ai-const';
import emailUtils from '../utils/email-utils';
import aiParser from './ai/ai-parser';
import aiPrompt from './ai/ai-prompt';
import aiRepo from './ai/ai-repo';
import aiQuota from './ai/ai-quota';
import aiProvider from './ai/ai-provider';
import aiInbound from './ai/ai-inbound';
import settingService from './setting-service';
import emailService from './email-service';
import aiSemanticService from './ai/ai-semantic-service';

const TARGET_LANGS = ['zh-CN', 'zh-TW', 'en', 'ja', 'ko', 'fr', 'de', 'es', 'ru'];

// 入站只做零成本的确定性抽取；需要模型的部分全部在 ctx.waitUntil 里异步完成。
const aiService = {
	extractCode(email, options = {}) {
		if (!this.shouldExtractCode(options.aiCode, options.aiCodeFilter, email)) {
			return '';
		}
		const subject = email?.subject || '';
		const body = emailUtils.formatText(email?.text || '') || emailUtils.htmlToText(email?.html || '');
		return aiParser.extractCodeRegex(subject, body);
	},

	shouldExtractCode(aiCode, aiCodeFilterStr, email) {
		if (aiCode !== settingConst.aiCode.OPEN) {
			return false;
		}

		const filterList = aiCodeFilterStr ? aiCodeFilterStr.split(',').map(item => item.trim().toLowerCase()).filter(Boolean) : [];

		if (filterList.length === 0) {
			return true;
		}

		const fromEmail = (email?.from?.address || '').trim().toLowerCase();
		const fromDomain = emailUtils.getDomain(fromEmail).toLowerCase();

		return filterList.some(item => item === fromEmail || item === fromDomain);
	},

	scheduleInbound(c, ctx, params) {
		return aiInbound.schedule(c, ctx, params);
	},

	normalizeLang(value) {
		const lang = String(value || '').trim();
		if (TARGET_LANGS.includes(lang)) {
			return lang;
		}
		const lower = lang.toLowerCase();
		if (lower.startsWith('zh-tw') || lower === 'zh-hant') return 'zh-TW';
		if (lower.startsWith('zh')) return 'zh-CN';
		if (lower.startsWith('en')) return 'en';
		if (lower.startsWith('ja')) return 'ja';
		if (lower.startsWith('ko')) return 'ko';
		if (lower.startsWith('fr')) return 'fr';
		if (lower.startsWith('de')) return 'de';
		if (lower.startsWith('es')) return 'es';
		if (lower.startsWith('ru')) return 'ru';
		return 'zh-CN';
	},

	// 单封 / 整条会话总结：只负责取上下文和调用引擎，缓存与配额在接口层。
	async buildSummaryMessages(c, emailRow, threadMode) {
		if (threadMode) {
			const rows = await emailService.threadMessages(c, emailRow.threadKey, emailRow.userId, 12);
			return aiPrompt.buildThreadMessages({ messages: rows });
		}
		return aiPrompt.buildSummaryMessages({
			from: `${emailRow.name || ''} <${emailRow.sendEmail || ''}>`,
			subject: emailRow.subject || '',
			body: aiPrompt.extractCleanBody({ html: emailRow.content, text: emailRow.text })
		});
	},

	async *summarizeStream(c, { messages, signal, onUsage, onStart }) {
		yield* aiProvider.chatStream(c, {
			tier: 'smart',
			messages,
			maxTokens: 900,
			temperature: 0.3,
			signal,
			onUsage,
			onStart
		});
	},

	// 分段译文：一次非流式调用拿结构化结果，接口层再逐段 SSE 下发。
	async translate(c, { emailRow, targetLang }) {
		const paragraphs = aiPrompt.splitParagraphs({ html: emailRow.content, text: emailRow.text });
		if (paragraphs.length === 0) {
			return { paragraphs: [], translated: [], usage: null, provider: '', model: '', latencyMs: 0 };
		}

		return this.translateTexts(c, { texts: paragraphs, targetLang });
	},

	// 按编号翻译一组文本；纯文本分段与 HTML 正文块共用这一条链路。
	async translateTexts(c, { texts, targetLang }) {
		const paragraphs = (texts || []).map(text => String(text || ''));
		if (paragraphs.length === 0) {
			return { paragraphs: [], translated: [], usage: null, provider: '', model: '', latencyMs: 0 };
		}

		const started = Date.now();
		const result = await aiProvider.chatJson(c, {
			tier: 'smart',
			messages: aiPrompt.buildTranslateMessages({ paragraphs, targetLang }),
			// 分段上限 4500 字，译文按中文约 0.3 字/源字符估算，留足 reasoning 余量。
			maxTokens: 4096,
			temperature: 0.2,
			timeoutMs: 25000,
			jsonMode: true
		});

		const parsed = aiParser.parseStrictJson(result.text) || {};
		const translated = paragraphs.map((_, index) => {
			const value = parsed[index + 1] ?? parsed[String(index + 1)] ?? '';
			return String(value || '').trim();
		});

		return {
			paragraphs,
			translated,
			usage: result.usage,
			provider: result.provider,
			model: result.model,
			latencyMs: Date.now() - started
		};
	},

	async *translateTextStream(c, { text, targetLang, signal, onUsage, onStart }) {
		yield* aiProvider.chatStream(c, {
			tier: 'fast',
			messages: aiPrompt.buildSelectionTranslateMessages({ text, targetLang }),
			maxTokens: 800,
			temperature: 0.2,
			signal,
			onUsage,
			onStart
		});
	},

	// Phase 2：快捷回复（非流式，3 条）。
	async smartReplies(c, { emailRow }) {
		const body = aiPrompt.extractCleanBody({ html: emailRow.content, text: emailRow.text }, 2000);
		const started = Date.now();
		const result = await aiProvider.chatJson(c, {
			tier: 'fast',
			messages: aiPrompt.buildSmartReplyMessages({ subject: emailRow.subject || '', body }),
			maxTokens: 320,
			temperature: 0.6,
			jsonMode: true
		});

		const replies = aiParser.sanitizeReplies(aiParser.parseStrictJson(result.text));
		return {
			replies,
			provider: result.provider,
			model: result.model,
			usage: result.usage,
			latencyMs: Date.now() - started
		};
	},

	// Phase 2：写信副驾驶（流式）。
	async *composeStream(c, { mode, content, tone, targetLang, signal, onUsage, onStart }) {
		yield* aiProvider.chatStream(c, {
			tier: 'smart',
			messages: aiPrompt.buildComposeMessages({ mode, content, tone, targetLang }),
			maxTokens: 1400,
			temperature: 0.4,
			signal,
			onUsage,
			onStart
		});
	},

	// Phase 2：自然语言搜索（非流式，输出白名单过滤条件）。
	async parseSearch(c, { query, timeZone }) {
		const now = new Date().toISOString().slice(0, 16).replace('T', ' ');
		const started = Date.now();
		const result = await aiProvider.chatJson(c, {
			tier: 'fast',
			messages: aiPrompt.buildSearchMessages({ query, now, timeZone: timeZone || 'UTC' }),
			maxTokens: 320,
			temperature: 0,
			jsonMode: true
		});

		return {
			filters: aiParser.sanitizeSearchFilters(aiParser.parseStrictJson(result.text)),
			provider: result.provider,
			model: result.model,
			usage: result.usage,
			latencyMs: Date.now() - started
		};
	},

	// Phase 3：Ask this Email（流式问答，只依据这封邮件）。
	async *askStream(c, { emailRow, question, signal, onUsage, onStart }) {
		const body = aiPrompt.extractCleanBody({ html: emailRow.content, text: emailRow.text }, 3500);
		yield* aiProvider.chatStream(c, {
			tier: 'smart',
			messages: aiPrompt.buildAskMessages({
				subject: emailRow.subject || '',
				from: `${emailRow.name || ''} <${emailRow.sendEmail || ''}>`,
				body,
				question
			}),
			maxTokens: 800,
			temperature: 0.2,
			signal,
			onUsage,
			onStart
		});
	},

	// 确定性检查：不花 Token 也能抓到最常见的问题。
	deterministicPreSendIssues({ subject = '', body = '', attachments = [], recipients = [] }) {
		const issues = [];
		const text = String(body || '');

		if (!String(subject || '').trim()) {
			issues.push({ type: 'other', severity: 'warning', code: 'emptySubject', message: '' });
		}
		if (!text.trim()) {
			issues.push({ type: 'other', severity: 'error', code: 'emptyBody', message: '' });
		}
		if ((recipients || []).length === 0) {
			issues.push({ type: 'other', severity: 'error', code: 'noRecipient', message: '' });
		}
		if (/(附件|attach|简历|合同|发票|报价单)/i.test(text) && (attachments || []).length === 0) {
			issues.push({ type: 'missing_attachment', severity: 'error', code: 'missingAttachment', message: '' });
		}
		if (/(【[^】]{1,12}】|xxxx|XXX|TODO|待填)/.test(`${subject}\n${text}`)) {
			issues.push({ type: 'placeholder', severity: 'warning', code: 'placeholder', message: '' });
		}
		if (/(身份证号|银行卡号|\b\d{15,19}\b)/.test(text)) {
			issues.push({ type: 'sensitive', severity: 'warning', code: 'sensitive', message: '' });
		}

		return issues;
	},

	// Phase 3：发信前体检；AI 失败时退回确定性检查结果。
	async preSendCheck(c, { subject, body, attachments, recipients }) {
		const deterministic = this.deterministicPreSendIssues({ subject, body, attachments, recipients });
		const started = Date.now();

		try {
			const result = await aiProvider.chatJson(c, {
				tier: 'fast',
				messages: aiPrompt.buildPreSendMessages({ subject, body, attachments, recipients }),
				maxTokens: 400,
				temperature: 0,
				jsonMode: true
			});

			const sanitized = aiParser.sanitizePreSendResult(aiParser.parseStrictJson(result.text));
			const issues = [...deterministic, ...sanitized.issues].slice(0, 8);

			return {
				issues,
				tone: sanitized.tone,
				failed: false,
				provider: result.provider,
				model: result.model,
				usage: result.usage,
				latencyMs: Date.now() - started
			};
		} catch (error) {
			console.warn('ai pre-send check failed:', error?.message);
			return {
				issues: deterministic,
				tone: 'neutral',
				failed: true,
				provider: '',
				model: '',
				usage: null,
				latencyMs: Date.now() - started
			};
		}
	},

	// Phase 3：日程提取（供 .ics 下载）。
	async extractEvent(c, { emailRow }) {
		const body = aiPrompt.extractCleanBody({ html: emailRow.content, text: emailRow.text }, 2500);
		const started = Date.now();
		const result = await aiProvider.chatJson(c, {
			tier: 'fast',
			messages: aiPrompt.buildEventMessages({
				subject: emailRow.subject || '',
				from: `${emailRow.name || ''} <${emailRow.sendEmail || ''}>`,
				body,
				now: new Date().toISOString().slice(0, 19).replace('T', ' ')
			}),
			maxTokens: 400,
			temperature: 0,
			jsonMode: true
		});

		return {
			event: aiParser.sanitizeEventResult(aiParser.parseStrictJson(result.text)),
			provider: result.provider,
			model: result.model,
			usage: result.usage,
			latencyMs: Date.now() - started
		};
	},

	async detailCache(c, emailId, userId) {
		return aiRepo.getDetail(c, emailId, userId);
	},

	async saveSummary(c, emailId, userId, summary) {
		await aiRepo.saveDetailSummary(c, emailId, userId, summary);
	},

	async saveTranslation(c, emailId, userId, lang, paragraphs) {
		await aiRepo.saveTranslation(c, emailId, userId, lang, paragraphs);
	},

	recordUsage(c, row) {
		return aiRepo.upsertUsage(c, row);
	},

	// 记账挂在 ctx.waitUntil 上，不进入响应链路。
	scheduleUsage(c, promise) {
		try {
			c.executionCtx.waitUntil(promise);
		} catch (e) {
			promise.catch(error => console.warn('ai usage write failed:', error?.message));
		}
	},

	// 前端一次拿：AI 是否可用、今日主动额度、指定邮件的入站元数据。
	async meta(c, userId, emailIds) {
		let setting = null;
		try {
			setting = await settingService.query(c);
		} catch (error) {
			console.warn('ai meta: setting unavailable', error?.message);
		}

		const limits = await aiQuota.roleLimits(c, userId);
		let usage = { day: aiQuota.dayKey(), activeUsed: 0, inboundUsed: 0 };
		try {
			usage = await aiQuota.usageSnapshot(c, userId);
		} catch (e) {
			console.warn('ai meta: quota unavailable', e.message);
		}

		let items = new Map();
		try {
			items = await aiRepo.selectMany(c, emailIds);
		} catch (e) {
			console.warn('ai meta: email_ai unavailable', e.message);
		}

		return {
			enabled: Boolean(setting && aiProvider.isConfigured(setting, c.env)),
			inboundEnabled: Boolean(setting && Number(setting.aiInboundSwitch) === aiSwitchConst.OPEN),
			semanticEnabled: Boolean(setting && aiSemanticService.isEnabled(setting, c.env)),
			activeLimit: limits.active,
			day: usage.day,
			activeUsed: usage.activeUsed,
			items: Object.fromEntries(items)
		};
	}
};

export default aiService;
