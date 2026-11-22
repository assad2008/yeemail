import { describe, it, expect, vi } from 'vitest';

// Workers AI 分支只依赖 setting 里的 provider，这里固定成 workers_ai，避免读 D1。
vi.mock('../src/service/setting-service.js', () => ({
	default: {
		query: async () => ({ aiProvider: 'workers_ai', aiFastModel: '@cf/mock-model', aiSmartModel: '@cf/mock-model' })
	}
}));

const { default: aiProvider } = await import('../src/service/ai/ai-provider.js');

function sseStream(raw) {
	return new ReadableStream({
		start(controller) {
			controller.enqueue(new TextEncoder().encode(raw));
			controller.close();
		}
	});
}

// 线上真实抓包：DeepSeek 这类 OpenAI 兼容模型只吐 choices[0].delta.content，
// 结束块是一条 {"response":"","usage":{...}}。
const OPENAI_STYLE_SSE = [
	'data: {"id":"chatcmpl-1","object":"chat.completion.chunk","choices":[{"index":0,"delta":{"role":"assistant","content":""},"finish_reason":null}]}',
	'data: {"id":"chatcmpl-1","object":"chat.completion.chunk","choices":[{"index":0,"delta":{"reasoning_content":"Need summary."},"finish_reason":null}]}',
	'data: {"id":"chatcmpl-1","object":"chat.completion.chunk","choices":[{"index":0,"delta":{"content":"这封邮件"},"finish_reason":null}]}',
	'data: {"id":"chatcmpl-1","object":"chat.completion.chunk","choices":[{"index":0,"delta":{"content":"需要续费。"},"finish_reason":"stop"}],"usage":{"prompt_tokens":120,"completion_tokens":18,"total_tokens":138}}',
	'data: {"response":"","usage":{"prompt_tokens":120,"completion_tokens":18,"total_tokens":138}}',
	''
].join('\n\n');

const LEGACY_STYLE_SSE = [
	'data: {"response":"这封邮件","p":"a"}',
	'data: {"response":"需要续费。","p":"b"}',
	''
].join('\n\n');

describe('提取流式增量', () => {
	it('兼容 Workers AI 原生 response 字段', () => {
		expect(aiProvider.extractStreamDelta({ response: '你好' })).toBe('你好');
	});

	it('兼容 OpenAI 兼容模型的 choices[0].delta.content', () => {
		expect(aiProvider.extractStreamDelta({ choices: [{ delta: { content: '你好' } }] })).toBe('你好');
	});

	it('content 为分段数组时拼接', () => {
		expect(aiProvider.extractStreamDelta({
			choices: [{ delta: { content: [{ type: 'text', text: '你' }, { type: 'text', text: '好' }] } }]
		})).toBe('你好');
	});

	it('空 response 与纯 reasoning 块返回空串', () => {
		expect(aiProvider.extractStreamDelta({ response: '', usage: { total_tokens: 3 } })).toBe('');
		expect(aiProvider.extractStreamDelta({ choices: [{ delta: { reasoning_content: '思考中' } }] })).toBe('');
		expect(aiProvider.extractStreamDelta(null)).toBe('');
		expect(aiProvider.extractStreamDelta({ choices: [] })).toBe('');
	});
});

describe('Workers AI 流式返回', () => {
	async function collect(rawSse) {
		const c = { env: { ai: { run: async () => sseStream(rawSse) } } };
		let text = '';
		let usage = null;
		for await (const delta of aiProvider.chatStream(c, {
			tier: 'smart',
			messages: [{ role: 'user', content: 'hi' }],
			onUsage: value => { usage = value; }
		})) {
			text += delta;
		}
		return { text, usage };
	}

	it('OpenAI 兼容模型的增量能被读到（回归：此前恒为空）', async () => {
		const { text, usage } = await collect(OPENAI_STYLE_SSE);
		expect(text).toBe('这封邮件需要续费。');
		expect(usage).toEqual({ promptTokens: 120, completionTokens: 18, totalTokens: 138, estimated: false });
	});

	it('原生 response 格式仍然可用（向后兼容）', async () => {
		const { text } = await collect(LEGACY_STYLE_SSE);
		expect(text).toBe('这封邮件需要续费。');
	});
});
