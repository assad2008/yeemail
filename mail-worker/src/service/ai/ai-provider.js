import settingService from '../setting-service';
import { AI_DEFAULT_MODEL, AI_JSON_TIMEOUT_MS, AI_STREAM_TIMEOUT_MS, aiProviderConst } from '../../const/ai-const';
import { estimateTokens } from './ai-parser';
import { assertSafeBaseUrl, normalizeBaseUrl } from './ai-url';

function errorWith(code) {
	const error = new Error(code);
	error.aiCode = code;
	return error;
}

function withTimeout(promise, timeoutMs, code) {
	let timer;
	const timeout = new Promise((_, reject) => {
		timer = setTimeout(() => reject(errorWith(code)), timeoutMs);
	});
	return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function createAbortHandle(timeoutMs, externalSignal) {
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(errorWith('ai_timeout')), timeoutMs);
	const onAbort = () => controller.abort(externalSignal?.reason || errorWith('ai_aborted'));
	if (externalSignal) {
		if (externalSignal.aborted) {
			onAbort();
		} else {
			externalSignal.addEventListener('abort', onAbort, { once: true });
		}
	}
	return {
		signal: controller.signal,
		cleanup() {
			clearTimeout(timer);
			externalSignal?.removeEventListener('abort', onAbort);
		}
	};
}

function contentToText(content) {
	if (typeof content === 'string') {
		return content;
	}
	if (Array.isArray(content)) {
		return content.map(item => (typeof item === 'string' ? item : item?.text || '')).join('');
	}
	return '';
}

function normalizeUsage(usage) {
	if (!usage || typeof usage !== 'object') {
		return null;
	}
	const promptTokens = Number(usage.prompt_tokens ?? usage.input_tokens ?? 0);
	const completionTokens = Number(usage.completion_tokens ?? usage.output_tokens ?? 0);
	const totalTokens = Number(usage.total_tokens ?? promptTokens + completionTokens);
	if (!promptTokens && !completionTokens && !totalTokens) {
		return null;
	}
	return {
		promptTokens: Math.max(0, promptTokens),
		completionTokens: Math.max(0, completionTokens),
		totalTokens: Math.max(0, totalTokens || promptTokens + completionTokens),
		estimated: false
	};
}

function estimateUsage(messages, text) {
	const prompt = (messages || []).map(item => contentToText(item?.content) || String(item?.content || '')).join('\n');
	const promptTokens = estimateTokens(prompt);
	const completionTokens = estimateTokens(contentToText(text) || String(text || ''));
	return {
		promptTokens,
		completionTokens,
		totalTokens: promptTokens + completionTokens,
		estimated: true
	};
}

async function resolveConfig(c, tier = 'fast') {
	const setting = await settingService.query(c);
	const provider = setting.aiProvider === aiProviderConst.OPENAI
		? aiProviderConst.OPENAI
		: aiProviderConst.WORKERS_AI;

	const fastModel = setting.aiFastModel || c.env.ai_model || AI_DEFAULT_MODEL;
	const smartModel = setting.aiSmartModel || fastModel;
	const model = tier === 'smart' ? smartModel : fastModel;

	if (provider === aiProviderConst.OPENAI) {
		if (!setting.aiApiKey) {
			throw errorWith('ai_api_key_empty');
		}
		const baseUrl = assertSafeBaseUrl(setting.aiBaseUrl);
		return { provider, model, baseUrl, apiKey: setting.aiApiKey };
	}

	if (!c.env.ai || typeof c.env.ai.run !== 'function') {
		throw errorWith('ai_binding_missing');
	}
	return { provider, model };
}

// Workers AI 的流式返回有两种格式：
// 1) 原生文本生成模型：{ response: "增量" }
// 2) OpenAI 兼容模型（DeepSeek/Qwen/Llama 等）：{ choices: [{ delta: { content: "增量" } }] }
// 只认第一种会让第二类模型一字节都读不到，最终表现为「AI 服务暂时不可用」。
function extractStreamDelta(payload) {
	if (!payload || typeof payload !== 'object') {
		return '';
	}
	if (typeof payload.response === 'string' && payload.response) {
		return payload.response;
	}
	const choice = payload.choices?.[0];
	if (choice?.delta?.content != null) {
		return contentToText(choice.delta.content);
	}
	if (choice?.message?.content != null) {
		return contentToText(choice.message.content);
	}
	return '';
}

function extractWorkersText(result) {
	if (typeof result === 'string') {
		return result;
	}
	if (!result || typeof result !== 'object') {
		return '';
	}
	if (typeof result.response === 'string') {
		return result.response;
	}
	if (result.response && typeof result.response === 'object') {
		return JSON.stringify(result.response);
	}
	const content = result.choices?.[0]?.message?.content;
	if (content != null) {
		return contentToText(content);
	}
	return '';
}

async function callWorkersJson(c, config, options) {
	const { messages, maxTokens, temperature, timeoutMs, disableReasoning } = options;
	const input = {
		messages,
		temperature,
		max_tokens: maxTokens
	};
	// 推理模型会把 max_tokens 全部用在思考上，content 为空；固定为短输出时关闭思考。
	if (disableReasoning) {
		input.reasoning_effort = 'none';
		input.chat_template_kwargs = { enable_thinking: false };
	}
	const result = await withTimeout(
		c.env.ai.run(config.model, input),
		timeoutMs,
		'ai_timeout'
	);
	const text = extractWorkersText(result);
	return { text, usage: normalizeUsage(result?.usage) };
}

async function callOpenAiJson(c, config, options) {
	const { messages, maxTokens, temperature, timeoutMs, jsonMode } = options;
	const handle = createAbortHandle(timeoutMs, options.signal);
	const endpoint = `${config.baseUrl}/chat/completions`;

	const request = async (useJsonMode) => {
		const body = {
			model: config.model,
			messages,
			temperature,
			max_tokens: maxTokens
		};
		if (useJsonMode) {
			body.response_format = { type: 'json_object' };
		}
		return fetch(endpoint, {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				Authorization: `Bearer ${config.apiKey}`
			},
			body: JSON.stringify(body),
			signal: handle.signal
		});
	};

	try {
		let resp = await request(Boolean(jsonMode));
		// 部分兼容端不支持 response_format，降级重试一次。
		if (resp.status === 400 && jsonMode) {
			resp = await request(false);
		}
		if (!resp.ok) {
			const detail = await resp.text().catch(() => '');
			throw errorWith(`ai_http_${resp.status}${detail ? `:${detail.slice(0, 120)}` : ''}`);
		}
		const data = await resp.json();
		const text = contentToText(data?.choices?.[0]?.message?.content);
		return { text, usage: normalizeUsage(data?.usage) };
	} finally {
		handle.cleanup();
	}
}

async function* iterateSSE(stream) {
	const reader = stream.getReader();
	const decoder = new TextDecoder();
	let buffer = '';

	try {
		while (true) {
			const { done, value } = await reader.read();
			if (done) {
				break;
			}
			buffer += decoder.decode(value, { stream: true });

			while (true) {
				const match = buffer.match(/\r?\n\r?\n/);
				if (!match) {
					break;
				}
				const chunk = buffer.slice(0, match.index);
				buffer = buffer.slice(match.index + match[0].length);
				const payloads = parseSseChunk(chunk);
				for (const payload of payloads) {
					yield payload;
				}
			}
		}

		for (const payload of parseSseChunk(buffer)) {
			yield payload;
		}
	} finally {
		try {
			reader.releaseLock();
		} catch {
			// 忽略释放失败
		}
	}
}

function parseSseChunk(chunk) {
	const payloads = [];
	for (const line of String(chunk || '').split('\n')) {
		const trimmed = line.trim();
		if (!trimmed.startsWith('data:')) {
			continue;
		}
		const raw = trimmed.slice(5).trim();
		if (!raw || raw === '[DONE]') {
			continue;
		}
		try {
			payloads.push(JSON.parse(raw));
		} catch {
			// 忽略半截 JSON：上层只关心能解析的增量
		}
	}
	return payloads;
}

async function* callOpenAiStream(c, config, options) {
	const { messages, maxTokens, temperature } = options;
	const handle = createAbortHandle(options.timeoutMs || AI_STREAM_TIMEOUT_MS, options.signal);
	const endpoint = `${config.baseUrl}/chat/completions`;

	const request = async (includeUsage) => {
		const body = {
			model: config.model,
			messages,
			temperature,
			max_tokens: maxTokens,
			stream: true
		};
		if (includeUsage) {
			body.stream_options = { include_usage: true };
		}
		return fetch(endpoint, {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				Authorization: `Bearer ${config.apiKey}`
			},
			body: JSON.stringify(body),
			signal: handle.signal
		});
	};

	try {
		let resp = await request(true);
		// 兼容端不支持 stream_options 时会 400，去掉该字段重试。
		if (resp.status === 400) {
			resp = await request(false);
		}
		if (!resp.ok || !resp.body) {
			const detail = await resp.text().catch(() => '');
			throw errorWith(`ai_http_${resp.status}${detail ? `:${detail.slice(0, 120)}` : ''}`);
		}
		let usage = null;
		for await (const payload of iterateSSE(resp.body)) {
			usage = normalizeUsage(payload?.usage) || usage;
			const delta = contentToText(payload?.choices?.[0]?.delta?.content);
			if (delta) {
				yield delta;
			}
		}
		options.onUsage?.(usage);
	} finally {
		handle.cleanup();
	}
}

async function* callWorkersStream(c, config, options) {
	const { messages, maxTokens, temperature } = options;
	const stream = await withTimeout(
		c.env.ai.run(config.model, {
			messages,
			temperature,
			max_tokens: maxTokens,
			stream: true
		}),
		options.timeoutMs || AI_STREAM_TIMEOUT_MS,
		'ai_timeout'
	);

	if (!stream) {
		throw errorWith('ai_empty_stream');
	}

	let usage = null;
	if (typeof stream === 'string') {
		yield stream;
		options.onUsage?.(null);
		return;
	}

	for await (const payload of iterateSSE(stream)) {
		usage = normalizeUsage(payload?.usage) || usage;
		const delta = extractStreamDelta(payload);
		if (delta) {
			yield delta;
		}
	}
	options.onUsage?.(usage);
}

const aiProvider = {
	resolveConfig,
	normalizeUsage,
	estimateUsage,
	extractStreamDelta,

	// 非流式：返回文本 + 用量（上游没给 usage 时按本地估算，标记 estimated）。
	async chatJson(c, options = {}) {
		const config = await this.resolveConfig(c, options.tier || 'fast');
		const started = Date.now();
		const payload = {
			messages: options.messages || [],
			maxTokens: options.maxTokens ?? 512,
			temperature: options.temperature ?? 0.1,
			timeoutMs: options.timeoutMs ?? AI_JSON_TIMEOUT_MS,
			jsonMode: options.jsonMode ?? true,
			disableReasoning: Boolean(options.disableReasoning),
			signal: options.signal
		};

		const result = config.provider === aiProviderConst.OPENAI
			? await callOpenAiJson(c, config, payload)
			: await callWorkersJson(c, config, payload);

		const usage = result.usage || this.estimateUsage(payload.messages, result.text);
		return {
			text: result.text,
			usage,
			provider: config.provider,
			model: config.model,
			latencyMs: Date.now() - started
		};
	},

	// 流式：向上层只吐纯文本 delta，引擎差异完全收口在这里。
	async *chatStream(c, options = {}) {
		const config = await this.resolveConfig(c, options.tier || 'smart');
		options.onStart?.({ provider: config.provider, model: config.model });
		const payload = {
			messages: options.messages || [],
			maxTokens: options.maxTokens ?? 1024,
			temperature: options.temperature ?? 0.3,
			timeoutMs: options.timeoutMs ?? AI_STREAM_TIMEOUT_MS,
			signal: options.signal,
			onUsage: options.onUsage
		};

		if (config.provider === aiProviderConst.OPENAI) {
			yield* callOpenAiStream(c, config, payload);
			return;
		}
		yield* callWorkersStream(c, config, payload);
	},

	isConfigured(setting, env) {
		if (setting?.aiProvider === aiProviderConst.OPENAI) {
			return Boolean(setting.aiApiKey && setting.aiBaseUrl);
		}
		return Boolean(env?.ai && typeof env.ai.run === 'function');
	},

	normalizeBaseUrl
};

export default aiProvider;
