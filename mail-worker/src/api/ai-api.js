import { streamSSE } from 'hono/streaming';
import app from '../hono/hono';
import aiService from '../service/ai-service';
import aiQuota from '../service/ai/ai-quota';
import aiParser from '../service/ai/ai-parser';
import aiHtml from '../service/ai/ai-html';
import emailService from '../service/email-service';
import aiDigestService from '../service/ai/ai-digest-service';
import aiSemanticService from '../service/ai/ai-semantic-service';
import aiKeyService from '../service/ai/ai-key-service';
import settingService from '../service/setting-service';
import result from '../model/result';
import BizError from '../error/biz-error';
import { t } from '../i18n/i18n';
import userContext from '../security/user-context';
import { aiActionConst, AI_TRANSLATION_CACHE_VERSION } from '../const/ai-const';

const MAX_BATCH = 50;
const MAX_SELECTION = 1500;

function parseEmailIds(value) {
	return String(value || '')
		.split(',')
		.map(item => Number(item.trim()))
		.filter(item => Number.isInteger(item) && item > 0)
		.slice(0, MAX_BATCH);
}

function noCache(c) {
	c.header('Cache-Control', 'no-cache, no-transform');
	c.header('X-Accel-Buffering', 'no');
}

function messagesText(messages) {
	return (messages || []).map(item => String(item?.content || '')).join('\n');
}

function usageOf(usage, prompt, completion) {
	if (usage) {
		return usage;
	}
	const promptTokens = aiParser.estimateTokens(prompt);
	const completionTokens = aiParser.estimateTokens(completion);
	return { promptTokens, completionTokens, totalTokens: promptTokens + completionTokens, estimated: true };
}

async function requireEmail(c, emailId) {
	if (!Number.isInteger(emailId) || emailId <= 0) {
		throw new BizError(t('notExistData'), 400);
	}
	const userId = userContext.getUserId(c);
	const emailRow = await emailService.selectById(c, emailId, userId);
	if (!emailRow) {
		throw new BizError(t('notExistData'), 404);
	}
	return { userId, emailRow };
}

// 入站 AI 元数据（摘要/分类/验证码/风险）；仅本人邮件。
app.get('/ai/meta', async (c) => {
	const userId = userContext.getUserId(c);
	const emailIds = parseEmailIds(c.req.query('emailIds'));
	const data = await aiService.meta(c, userId, emailIds);
	return c.json(result.ok(data));
});

// 单封 / 整条会话总结：缓存命中直接返回 JSON，未命中走 SSE 逐字下发。
app.post('/ai/summarize', async (c) => {
	const body = await c.req.json().catch(() => ({}));
	const emailId = Number(body.emailId);
	const threadMode = Boolean(body.threadMode);
	const force = Boolean(body.force);
	const { userId, emailRow } = await requireEmail(c, emailId);

	if (!threadMode && !force) {
		const cache = await aiService.detailCache(c, emailId, userId);
		if (cache.detailSummary) {
			aiService.scheduleUsage(c, aiService.recordUsage(c, {
				userId,
				day: aiQuota.dayKey(),
				action: aiActionConst.SUMMARIZE,
				provider: 'cache',
				model: '',
				cacheHitCount: 1
			}));
			return c.json(result.ok({ cached: true, summary: cache.detailSummary }));
		}
	}

	const limits = await aiQuota.roleLimits(c, userId);
	await aiQuota.consumeActive(c, userId, limits.active);

	const messages = await aiService.buildSummaryMessages(c, emailRow, threadMode);
	const promptText = messagesText(messages);

	noCache(c);
	return streamSSE(c, async (stream) => {
		const controller = new AbortController();
		stream.onAbort(() => controller.abort());

		let text = '';
		let emitted = false;
		let meta = { provider: '', model: '' };
		let usage = null;

		try {
			for await (const delta of aiService.summarizeStream(c, {
				messages,
				signal: controller.signal,
				onStart: info => { meta = info || meta; },
				onUsage: value => { usage = value; }
			})) {
				if (!delta) {
					continue;
				}
				emitted = true;
				text += delta;
				await stream.writeSSE({ event: 'delta', data: JSON.stringify({ text: delta }) });
			}

			if (!text.trim()) {
				throw new Error('ai_empty_result');
			}

			if (!threadMode) {
				await aiService.saveSummary(c, emailId, userId, text);
			}

			const finalUsage = usageOf(usage, promptText, text);
			aiService.scheduleUsage(c, aiService.recordUsage(c, {
				userId,
				day: aiQuota.dayKey(),
				action: aiActionConst.SUMMARIZE,
				provider: meta.provider,
				model: meta.model,
				requestCount: 1,
				successCount: 1,
				promptTokens: finalUsage.promptTokens,
				completionTokens: finalUsage.completionTokens,
				totalTokens: finalUsage.totalTokens,
				estimatedCount: finalUsage.estimated ? 1 : 0,
				latencyMsSum: 0
			}));

			await stream.writeSSE({ event: 'done', data: JSON.stringify({ ok: true, summary: text }) });
		} catch (error) {
			if (controller.signal.aborted) {
				// 用户主动中断：一句话都没生成时把额度退回。
				if (!emitted) {
					await aiQuota.refundActive(c, userId).catch(() => {});
				}
				return;
			}
			// 一个字都没吐出去才退额度，避免"已生成但前端断开"重复白用。
			if (!emitted) {
				await aiQuota.refundActive(c, userId).catch(() => {});
			}
			console.warn('ai summarize failed:', error?.message);
			aiService.scheduleUsage(c, aiService.recordUsage(c, {
				userId,
				day: aiQuota.dayKey(),
				action: aiActionConst.SUMMARIZE,
				provider: meta.provider,
				model: meta.model,
				requestCount: 1,
				failCount: 1,
				promptTokens: estimateOrZero(usage?.promptTokens),
				completionTokens: estimateOrZero(usage?.completionTokens),
				totalTokens: estimateOrZero(usage?.totalTokens),
				estimatedCount: usage?.estimated ? 1 : 0
			}));
			await stream.writeSSE({ event: 'error', data: JSON.stringify({ message: t('aiUnavailable') }) });
		}
	});
});

function estimateOrZero(value) {
	return Number.isFinite(Number(value)) ? Number(value) : 0;
}

// 整封分段翻译：先拿结构化译文（失败可回退成 JSON 错误），再逐段 SSE 下发。
app.post('/ai/translate', async (c) => {
	const body = await c.req.json().catch(() => ({}));
	const emailId = Number(body.emailId);
	const force = Boolean(body.force);
	const targetLang = aiService.normalizeLang(body.targetLang || c.req.header('accept-language'));
	const { userId, emailRow } = await requireEmail(c, emailId);

	if (!force) {
		const cache = await aiService.detailCache(c, emailId, userId);
		const cached = cache.translations?.[targetLang];
		// 旧版本缓存（没有 version 字段）可能是按错误正文翻出来的，直接作废重翻。
		const fresh = Number(cached?.version) === AI_TRANSLATION_CACHE_VERSION;
		const cachedItems = fresh
			? (Array.isArray(cached.items)
				? cached.items
				: (Array.isArray(cached.paragraphs)
					? cached.paragraphs.map(text => ({ source: '', text }))
					: []))
			: [];
		if (cachedItems.length) {
			aiService.scheduleUsage(c, aiService.recordUsage(c, {
				userId,
				day: aiQuota.dayKey(),
				action: aiActionConst.TRANSLATE,
				provider: 'cache',
				model: '',
				cacheHitCount: 1
			}));
			return c.json(result.ok({ cached: true, targetLang, items: cachedItems }));
		}
	}

	const limits = await aiQuota.roleLimits(c, userId);
	await aiQuota.consumeActive(c, userId, limits.active);

	let payload;
	try {
		payload = await aiService.translate(c, { emailRow, targetLang });
	} catch (error) {
		await aiQuota.refundActive(c, userId).catch(() => {});
		console.warn('ai translate failed:', error?.message);
		throw new BizError(t('aiUnavailable'), 502);
	}

	aiService.scheduleUsage(c, aiService.recordUsage(c, {
		userId,
		day: aiQuota.dayKey(),
		action: aiActionConst.TRANSLATE,
		provider: payload.provider,
		model: payload.model,
		requestCount: 1,
		successCount: 1,
		promptTokens: payload.usage?.promptTokens || 0,
		completionTokens: payload.usage?.completionTokens || 0,
		totalTokens: payload.usage?.totalTokens || 0,
		estimatedCount: payload.usage?.estimated ? 1 : 0,
		latencyMsSum: payload.latencyMs
	}));

	const translated = payload.paragraphs.map((text, index) => payload.translated[index] || text);
	const items = payload.paragraphs.map((source, index) => ({ source, text: translated[index] }));

	// 没有可翻译正文时不写缓存，避免留下空译文让下次永远命中不了。
	if (items.length) {
		aiService.scheduleUsage(c, aiService.saveTranslation(c, emailId, userId, targetLang, items)
			.catch(error => console.warn('ai translation cache write failed:', error?.message)));
	}

	noCache(c);
	return streamSSE(c, async (stream) => {
		for (let index = 0; index < translated.length; index++) {
			await stream.writeSSE({
				event: 'paragraph',
				data: JSON.stringify({
					index,
					text: translated[index],
					source: payload.paragraphs[index] || ''
				})
			});
		}
		await stream.writeSSE({ event: 'done', data: JSON.stringify({ ok: true, targetLang }) });
	});
});

// 正文内联翻译：把译文逐文本节点写回 HTML（链接/样式/换行保持不动），前端用同一块正文区域渲染。
app.post('/ai/translateBody', async (c) => {
	const body = await c.req.json().catch(() => ({}));
	const emailId = Number(body.emailId);
	const force = Boolean(body.force);
	const targetLang = aiService.normalizeLang(body.targetLang || c.req.header('accept-language'));
	const { userId, emailRow } = await requireEmail(c, emailId);

	const html = emailRow.content || aiHtml.textToHtml(emailRow.text);
	const { document, nodes } = aiHtml.parseHtmlBlocks(html);
	if (nodes.length === 0) {
		return c.json(result.ok({ html, targetLang, total: 0, translated: 0, cached: false }));
	}

	// 一次模型调用能覆盖的片段：逐文本节点切分后片段更碎，上限放宽到 80 段，
	// 超出预算的片段保持原文，避免整封长邮件翻译超时。
	const texts = [];
	let used = 0;
	for (const node of nodes) {
		if (texts.length >= 80 || used + node.text.length > 4500) {
			break;
		}
		texts.push(node.text);
		used += node.text.length;
	}
	if (texts.length === 0) {
		return c.json(result.ok({ html, targetLang, total: nodes.length, translated: 0, cached: false }));
	}

	const cacheKey = `html:${targetLang}`;
	const cache = await aiService.detailCache(c, emailId, userId);
	const cached = cache.translations?.[cacheKey];
	const hit = !force
		&& Number(cached?.version) === AI_TRANSLATION_CACHE_VERSION
		&& Array.isArray(cached.items)
		&& cached.items.length === texts.length
		&& cached.items.every((item, index) => item?.source === texts[index]);

	if (hit) {
		aiHtml.applyHtmlBlocks(nodes, cached.items.map(item => item.text));
		aiService.scheduleUsage(c, aiService.recordUsage(c, {
			userId,
			day: aiQuota.dayKey(),
			action: aiActionConst.TRANSLATE,
			provider: 'cache',
			model: '',
			cacheHitCount: 1
		}));
		return c.json(result.ok({
			html: aiHtml.serializeHtml(document),
			targetLang,
			total: nodes.length,
			translated: texts.length,
			cached: true
		}));
	}

	const limits = await aiQuota.roleLimits(c, userId);
	await aiQuota.consumeActive(c, userId, limits.active);

	let payload;
	try {
		payload = await aiService.translateTexts(c, { texts, targetLang });
	} catch (error) {
		await aiQuota.refundActive(c, userId).catch(() => {});
		console.warn('ai translate body failed:', error?.message);
		throw new BizError(t('aiUnavailable'), 502);
	}

	if (payload.translated.every(text => !text)) {
		await aiQuota.refundActive(c, userId).catch(() => {});
		console.warn('ai translate body empty result:', aiService.normalizeLang(targetLang));
		throw new BizError(t('aiUnavailable'), 502);
	}

	const translated = payload.paragraphs.map((source, index) => payload.translated[index] || source);
	aiHtml.applyHtmlBlocks(nodes, translated);

	aiService.scheduleUsage(c, aiService.recordUsage(c, {
		userId,
		day: aiQuota.dayKey(),
		action: aiActionConst.TRANSLATE,
		provider: payload.provider,
		model: payload.model,
		requestCount: 1,
		successCount: 1,
		promptTokens: payload.usage?.promptTokens || 0,
		completionTokens: payload.usage?.completionTokens || 0,
		totalTokens: payload.usage?.totalTokens || 0,
		estimatedCount: payload.usage?.estimated ? 1 : 0,
		latencyMsSum: payload.latencyMs
	}));

	aiService.scheduleUsage(c, aiService.saveTranslation(c, emailId, userId, cacheKey,
		texts.map((source, index) => ({ source, text: translated[index] })))
		.catch(error => console.warn('ai translation cache write failed:', error?.message)));

	return c.json(result.ok({
		html: aiHtml.serializeHtml(document),
		targetLang,
		total: nodes.length,
		translated: texts.length,
		cached: false
	}));
});

// 划词翻译：纯流式，不写缓存。
app.post('/ai/translateText', async (c) => {
	const body = await c.req.json().catch(() => ({}));
	const text = String(body.text || '').trim().slice(0, MAX_SELECTION);
	if (!text) {
		throw new BizError(t('notExistData'), 400);
	}

	const userId = userContext.getUserId(c);
	const targetLang = aiService.normalizeLang(body.targetLang || c.req.header('accept-language'));
	const limits = await aiQuota.roleLimits(c, userId);
	await aiQuota.consumeActive(c, userId, limits.active);

	const messages = [{ role: 'user', content: text }];
	let meta = { provider: '', model: '' };
	let usage = null;

	noCache(c);
	return streamSSE(c, async (stream) => {
		const controller = new AbortController();
		stream.onAbort(() => controller.abort());
		let emitted = false;
		let fullText = '';

		try {
			for await (const delta of aiService.translateTextStream(c, {
				text,
				targetLang,
				signal: controller.signal,
				onStart: info => { meta = info || meta; },
				onUsage: value => { usage = value; }
			})) {
				emitted = true;
				fullText += delta;
				await stream.writeSSE({ event: 'delta', data: JSON.stringify({ text: delta }) });
			}

			const finalUsage = usageOf(usage, messages[0].content, fullText);
			aiService.scheduleUsage(c, aiService.recordUsage(c, {
				userId,
				day: aiQuota.dayKey(),
				action: aiActionConst.TRANSLATE,
				provider: meta.provider,
				model: meta.model,
				requestCount: 1,
				successCount: 1,
				promptTokens: finalUsage.promptTokens,
				completionTokens: finalUsage.completionTokens,
				totalTokens: finalUsage.totalTokens,
				estimatedCount: finalUsage.estimated ? 1 : 0
			}));

			await stream.writeSSE({ event: 'done', data: JSON.stringify({ ok: true }) });
		} catch (error) {
			if (controller.signal.aborted) {
				if (!emitted) {
					await aiQuota.refundActive(c, userId).catch(() => {});
				}
				return;
			}
			if (!emitted) {
				await aiQuota.refundActive(c, userId).catch(() => {});
			}
			await stream.writeSSE({ event: 'error', data: JSON.stringify({ message: t('aiUnavailable') }) });
		}
	});
});

// 详情页底部 3 条快捷回复：非流式，一次拿完。
app.post('/ai/smartReplies', async (c) => {
	const body = await c.req.json().catch(() => ({}));
	const emailId = Number(body.emailId);
	const { userId, emailRow } = await requireEmail(c, emailId);

	const limits = await aiQuota.roleLimits(c, userId);
	await aiQuota.consumeActive(c, userId, limits.active);

	try {
		const data = await aiService.smartReplies(c, { emailRow });
		if (data.replies.length === 0) {
			throw new Error('ai_empty_replies');
		}

		aiService.scheduleUsage(c, aiService.recordUsage(c, {
			userId,
			day: aiQuota.dayKey(),
			action: aiActionConst.SMART_REPLY,
			provider: data.provider,
			model: data.model,
			requestCount: 1,
			successCount: 1,
			promptTokens: data.usage?.promptTokens || 0,
			completionTokens: data.usage?.completionTokens || 0,
			totalTokens: data.usage?.totalTokens || 0,
			estimatedCount: data.usage?.estimated ? 1 : 0,
			latencyMsSum: data.latencyMs
		}));

		return c.json(result.ok({ replies: data.replies }));
	} catch (error) {
		await aiQuota.refundActive(c, userId).catch(() => {});
		console.warn('ai smart replies failed:', error?.message);
		throw new BizError(t('aiUnavailable'), 502);
	}
});

const COMPOSE_MODES = ['polish', 'expand', 'shorten', 'tone', 'translate'];

// 写信副驾驶：扩写/润色/精简/改语气/翻译，统一流式返回纯文本。
app.post('/ai/compose', async (c) => {
	const body = await c.req.json().catch(() => ({}));
	const content = String(body.content || '').slice(0, 4000);
	if (!content.trim()) {
		throw new BizError(t('notExistData'), 400);
	}

	const mode = COMPOSE_MODES.includes(String(body.mode || '')) ? String(body.mode) : 'polish';
	const tone = String(body.tone || '').slice(0, 20);
	const targetLang = aiService.normalizeLang(body.targetLang || 'en');

	const userId = userContext.getUserId(c);
	const limits = await aiQuota.roleLimits(c, userId);
	await aiQuota.consumeActive(c, userId, limits.active);

	let meta = { provider: '', model: '' };
	let usage = null;

	noCache(c);
	return streamSSE(c, async (stream) => {
		const controller = new AbortController();
		stream.onAbort(() => controller.abort());
		let emitted = false;
		let text = '';

		try {
			for await (const delta of aiService.composeStream(c, {
				mode,
				content,
				tone,
				targetLang,
				signal: controller.signal,
				onStart: info => { meta = info || meta; },
				onUsage: value => { usage = value; }
			})) {
				emitted = true;
				text += delta;
				await stream.writeSSE({ event: 'delta', data: JSON.stringify({ text: delta }) });
			}

			if (!text.trim()) {
				throw new Error('ai_empty_result');
			}

			const finalUsage = usageOf(usage, content, text);
			aiService.scheduleUsage(c, aiService.recordUsage(c, {
				userId,
				day: aiQuota.dayKey(),
				action: aiActionConst.COMPOSE,
				provider: meta.provider,
				model: meta.model,
				requestCount: 1,
				successCount: 1,
				promptTokens: finalUsage.promptTokens,
				completionTokens: finalUsage.completionTokens,
				totalTokens: finalUsage.totalTokens,
				estimatedCount: finalUsage.estimated ? 1 : 0
			}));

			await stream.writeSSE({ event: 'done', data: JSON.stringify({ ok: true, text }) });
		} catch (error) {
			if (controller.signal.aborted) {
				if (!emitted) {
					await aiQuota.refundActive(c, userId).catch(() => {});
				}
				return;
			}
			if (!emitted) {
				await aiQuota.refundActive(c, userId).catch(() => {});
			}
			await stream.writeSSE({ event: 'error', data: JSON.stringify({ message: t('aiUnavailable') }) });
		}
	});
});

// 自然语言搜索：只回白名单过滤条件，前端负责展示 Tags 并调用现有列表接口。
app.post('/ai/parseSearch', async (c) => {
	const body = await c.req.json().catch(() => ({}));
	const query = String(body.query || '').trim().slice(0, 500);
	if (!query) {
		throw new BizError(t('notExistData'), 400);
	}

	const userId = userContext.getUserId(c);
	const limits = await aiQuota.roleLimits(c, userId);
	await aiQuota.consumeActive(c, userId, limits.active);

	try {
		const data = await aiService.parseSearch(c, {
			query,
			timeZone: body.timeZone || 'UTC'
		});

		aiService.scheduleUsage(c, aiService.recordUsage(c, {
			userId,
			day: aiQuota.dayKey(),
			action: aiActionConst.SEARCH,
			provider: data.provider,
			model: data.model,
			requestCount: 1,
			successCount: 1,
			promptTokens: data.usage?.promptTokens || 0,
			completionTokens: data.usage?.completionTokens || 0,
			totalTokens: data.usage?.totalTokens || 0,
			estimatedCount: data.usage?.estimated ? 1 : 0,
			latencyMsSum: data.latencyMs
		}));

		return c.json(result.ok({ filters: data.filters }));
	} catch (error) {
		await aiQuota.refundActive(c, userId).catch(() => {});
		console.warn('ai parse search failed:', error?.message);
		throw new BizError(t('aiUnavailable'), 502);
	}
});

// 详情页「Ask this Email」：只依据当前邮件回答，流式返回。
app.post('/ai/ask', async (c) => {
	const body = await c.req.json().catch(() => ({}));
	const emailId = Number(body.emailId);
	const question = String(body.question || '').trim().slice(0, 500);
	if (!question) {
		throw new BizError(t('notExistData'), 400);
	}

	const { userId, emailRow } = await requireEmail(c, emailId);
	const limits = await aiQuota.roleLimits(c, userId);
	await aiQuota.consumeActive(c, userId, limits.active);

	let meta = { provider: '', model: '' };
	let usage = null;

	noCache(c);
	return streamSSE(c, async (stream) => {
		const controller = new AbortController();
		stream.onAbort(() => controller.abort());
		let emitted = false;
		let text = '';

		try {
			for await (const delta of aiService.askStream(c, {
				emailRow,
				question,
				signal: controller.signal,
				onStart: info => { meta = info || meta; },
				onUsage: value => { usage = value; }
			})) {
				emitted = true;
				text += delta;
				await stream.writeSSE({ event: 'delta', data: JSON.stringify({ text: delta }) });
			}

			if (!text.trim()) {
				throw new Error('ai_empty_result');
			}

			const finalUsage = usageOf(usage, `${emailRow.subject || ''}\n${question}`, text);
			aiService.scheduleUsage(c, aiService.recordUsage(c, {
				userId,
				day: aiQuota.dayKey(),
				action: aiActionConst.ASK,
				provider: meta.provider,
				model: meta.model,
				requestCount: 1,
				successCount: 1,
				promptTokens: finalUsage.promptTokens,
				completionTokens: finalUsage.completionTokens,
				totalTokens: finalUsage.totalTokens,
				estimatedCount: finalUsage.estimated ? 1 : 0
			}));

			await stream.writeSSE({ event: 'done', data: JSON.stringify({ ok: true, answer: text }) });
		} catch (error) {
			if (controller.signal.aborted) {
				if (!emitted) {
					await aiQuota.refundActive(c, userId).catch(() => {});
				}
				return;
			}
			if (!emitted) {
				await aiQuota.refundActive(c, userId).catch(() => {});
			}
			await stream.writeSSE({ event: 'error', data: JSON.stringify({ message: t('aiUnavailable') }) });
		}
	});
});

// 发信前体检：确定性检查 + AI 补充，AI 失败也返回确定性结果。
app.post('/ai/preSendCheck', async (c) => {
	const body = await c.req.json().catch(() => ({}));
	const subject = String(body.subject || '').slice(0, 200);
	const content = String(body.content || '').slice(0, 8000);
	const attachments = Array.isArray(body.attachments) ? body.attachments.slice(0, 30) : [];
	const recipients = Array.isArray(body.recipients) ? body.recipients.slice(0, 50) : [];

	const userId = userContext.getUserId(c);
	const limits = await aiQuota.roleLimits(c, userId);
	await aiQuota.consumeActive(c, userId, limits.active);

	const data = await aiService.preSendCheck(c, {
		subject,
		body: content,
		attachments,
		recipients
	});

	if (data.failed && !data.usage) {
		await aiQuota.refundActive(c, userId).catch(() => {});
	}

	if (data.usage) {
		aiService.scheduleUsage(c, aiService.recordUsage(c, {
			userId,
			day: aiQuota.dayKey(),
			action: aiActionConst.PRE_SEND,
			provider: data.provider,
			model: data.model,
			requestCount: 1,
			successCount: data.failed ? 0 : 1,
			failCount: data.failed ? 1 : 0,
			promptTokens: data.usage.promptTokens,
			completionTokens: data.usage.completionTokens,
			totalTokens: data.usage.totalTokens,
			estimatedCount: data.usage.estimated ? 1 : 0,
			latencyMsSum: data.latencyMs
		}));
	}

	return c.json(result.ok({
		issues: data.issues,
		tone: data.tone,
		degraded: data.failed
	}));
});

function escapeIcs(value) {
	return String(value || '')
		.replace(/\\/g, '\\\\')
		.replace(/\n/g, '\\n')
		.replace(/,/g, '\\,')
		.replace(/;/g, '\\;');
}

function icsTime(value, allDay = false) {
	const text = String(value || '').replace(/[-:]/g, '');
	if (allDay) {
		return { key: 'DTSTART;VALUE=DATE', value: text.slice(0, 8) };
	}
	return { key: 'DTSTART', value: text.endsWith('Z') ? text : `${text}Z` };
}

function buildIcs(event) {
	const start = icsTime(event.start, event.allDay);
	const endValue = event.end ? icsTime(event.end, event.allDay) : { value: start.value };
	const lines = [
		'BEGIN:VCALENDAR',
		'VERSION:2.0',
		'PRODID:-//Cloud Mail//AI Calendar//CN',
		'CALSCALE:GREGORIAN',
		'BEGIN:VEVENT',
		`UID:${Date.now()}@cloud-mail`,
		`DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`,
		`${start.key}:${start.value}`,
		`${event.end ? (event.allDay ? 'DTEND;VALUE=DATE' : 'DTEND') : 'DTEND'}:${endValue.value}`,
		`SUMMARY:${escapeIcs(event.title || 'Event')}`
	];
	if (event.location) {
		lines.push(`LOCATION:${escapeIcs(event.location)}`);
	}
	if (event.description) {
		lines.push(`DESCRIPTION:${escapeIcs(event.description)}`);
	}
	lines.push('END:VEVENT', 'END:VCALENDAR');
	return lines.join('\r\n');
}

// 日程提取并下载 .ics。
app.get('/ai/calendar', async (c) => {
	const emailId = Number(c.req.query('emailId'));
	const { userId, emailRow } = await requireEmail(c, emailId);

	const limits = await aiQuota.roleLimits(c, userId);
	await aiQuota.consumeActive(c, userId, limits.active);

	try {
		const data = await aiService.extractEvent(c, { emailRow });
		if (!data.event.start) {
			throw new BizError(t('aiNoEventFound'), 404);
		}

		aiService.scheduleUsage(c, aiService.recordUsage(c, {
			userId,
			day: aiQuota.dayKey(),
			action: aiActionConst.CALENDAR,
			provider: data.provider,
			model: data.model,
			requestCount: 1,
			successCount: 1,
			promptTokens: data.usage?.promptTokens || 0,
			completionTokens: data.usage?.completionTokens || 0,
			totalTokens: data.usage?.totalTokens || 0,
			estimatedCount: data.usage?.estimated ? 1 : 0,
			latencyMsSum: data.latencyMs
		}));

		const ics = buildIcs(data.event);
		return new Response(ics, {
			headers: {
				'Content-Type': 'text/calendar; charset=utf-8',
				'Content-Disposition': 'attachment; filename="event.ics"',
				'Cache-Control': 'no-store'
			}
		});
	} catch (error) {
		await aiQuota.refundActive(c, userId).catch(() => {});
		if (error instanceof BizError) {
			throw error;
		}
		console.warn('ai calendar failed:', error?.message);
		throw new BizError(t('aiUnavailable'), 502);
	}
});

// 今日 AI 简报（由小时级 cron 生成）。
app.get('/ai/digest', async (c) => {
	const userId = userContext.getUserId(c);
	const data = await aiDigestService.latest(c, userId);
	return c.json(result.ok(data));
});

// 语义检索：Vectorize 未绑定或开关关闭时返回 enabled=false，前端自动隐藏入口。
app.post('/ai/semanticSearch', async (c) => {
	const body = await c.req.json().catch(() => ({}));
	const query = String(body.query || '').trim().slice(0, 300);
	if (!query) {
		throw new BizError(t('notExistData'), 400);
	}

	let setting = null;
	try {
		setting = await settingService.query(c);
	} catch (e) {
		setting = null;
	}

	if (!aiSemanticService.isEnabled(setting, c.env)) {
		return c.json(result.ok({ enabled: false, results: [] }));
	}

	const userId = userContext.getUserId(c);
	const limits = await aiQuota.roleLimits(c, userId);
	await aiQuota.consumeActive(c, userId, limits.active);

	try {
		const data = await aiSemanticService.search(c, {
			userId,
			query,
			topK: body.topK
		});
		return c.json(result.ok(data));
	} catch (error) {
		await aiQuota.refundActive(c, userId).catch(() => {});
		console.warn('ai semantic search failed:', error?.message);
		throw new BizError(t('aiUnavailable'), 502);
	}
});

// 个人 Scoped API Key：明文只在创建时返回一次。
app.get('/ai/keys', async (c) => {
	const userId = userContext.getUserId(c);
	const list = await aiKeyService.list(c, userId);
	return c.json(result.ok(list));
});

app.post('/ai/keys', async (c) => {
	const body = await c.req.json().catch(() => ({}));
	const userId = userContext.getUserId(c);
	const key = await aiKeyService.create(c, userId, {
		name: body.name,
		scopes: body.scopes
	});
	return c.json(result.ok(key));
});

app.delete('/ai/keys', async (c) => {
	const userId = userContext.getUserId(c);
	await aiKeyService.revoke(c, userId, c.req.query('keyId'));
	return c.json(result.ok());
});

export default app;
