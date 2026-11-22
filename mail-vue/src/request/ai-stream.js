import router from '@/router';
import { useSettingStore } from '@/store/setting.js';

const BASE = (import.meta.env.VITE_BASE_URL || '/api').replace(/\/+$/, '');

function authHeaders() {
	const { lang } = useSettingStore();
	const headers = {
		'Content-Type': 'application/json',
		'accept-language': lang || 'en'
	};
	const token = localStorage.getItem('token');
	if (token) {
		headers.Authorization = token;
	}
	return headers;
}

function handleUnauthorized() {
	localStorage.removeItem('token');
	router.replace('/login');
}

function parseEventBlock(block) {
	let event = 'message';
	let data = '';
	for (const line of block.split('\n')) {
		if (line.startsWith('event:')) {
			event = line.slice(6).trim();
		} else if (line.startsWith('data:')) {
			data += line.slice(5).trim();
		}
	}
	if (!data) {
		return null;
	}
	try {
		return { event, data: JSON.parse(data) };
	} catch {
		return null;
	}
}

/**
 * AI 流式请求：原生 fetch + ReadableStream，axios 做不到逐块读取。
 * 后端命中缓存时会直接返回 JSON（不是 SSE），这里统一回调 onDone(data)。
 */
export async function aiStream(path, payload, handlers = {}) {
	const { onDelta, onParagraph, onDone, onError, signal } = handlers;

	let response;
	try {
		response = await fetch(`${BASE}${path}`, {
			method: 'POST',
			headers: authHeaders(),
			body: JSON.stringify(payload || {}),
			signal
		});
	} catch (error) {
		if (error?.name !== 'AbortError') {
			onError?.({ message: String(error?.message || error) });
		}
		return;
	}

	const contentType = response.headers.get('content-type') || '';

	// 缓存命中 / 业务错误：统一是 { code, message, data } 的 JSON 信封。
	if (contentType.includes('application/json')) {
		let body = null;
		try {
			body = await response.json();
		} catch {
			onError?.({ message: 'AI response parse failed' });
			return;
		}
		if (body?.code === 401) {
			handleUnauthorized();
			return;
		}
		if (body?.code !== 200) {
			onError?.({ message: body?.message || 'AI request failed', code: body?.code });
			return;
		}
		onDone?.(body.data);
		return;
	}

	if (!response.ok || !response.body) {
		onError?.({ message: `AI request failed (${response.status})` });
		return;
	}

	const reader = response.body.getReader();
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
				const block = buffer.slice(0, match.index);
				buffer = buffer.slice(match.index + match[0].length);

				const parsed = parseEventBlock(block);
				if (!parsed) {
					continue;
				}
				if (parsed.event === 'delta') {
					onDelta?.(parsed.data?.text || '');
				} else if (parsed.event === 'paragraph') {
					onParagraph?.(parsed.data || {});
				} else if (parsed.event === 'done') {
					onDone?.(parsed.data);
				} else if (parsed.event === 'error') {
					onError?.(parsed.data || {});
				}
			}
		}
	} catch (error) {
		if (error?.name !== 'AbortError') {
			onError?.({ message: String(error?.message || error) });
		}
	} finally {
		try {
			reader.releaseLock();
		} catch {
			// 忽略释放失败
		}
	}
}

/**
 * 下载日程 .ics：需要带 Authorization 头，不能用 window.open。
 * 后端出错时返回 JSON 信封，这里解析成异常。
 */
export async function aiCalendarBlob(emailId) {
	const response = await fetch(`${BASE}/ai/calendar?emailId=${encodeURIComponent(emailId)}`, {
		headers: authHeaders()
	});
	const contentType = response.headers.get('content-type') || '';

	if (contentType.includes('application/json')) {
		const body = await response.json().catch(() => null);
		if (body?.code === 401) {
			handleUnauthorized();
			throw new Error('unauthorized');
		}
		throw new Error(body?.message || 'AI request failed');
	}

	if (!response.ok) {
		throw new Error(`AI request failed (${response.status})`);
	}
	return response.blob();
}

export default aiStream;
