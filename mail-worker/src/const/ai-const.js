// AI 相关常量独立成文件：不 import 任何 service，纯函数单测可以直接引用。
export const aiProviderConst = {
	WORKERS_AI: 'workers_ai',
	OPENAI: 'openai'
};

// email_ai.status
export const aiStatusConst = {
	PENDING: 0,
	DONE: 1,
	FAILED: 2,
	SKIPPED: 3
};

export const aiActionConst = {
	INBOUND: 'inbound',
	OTP_DETECTION: 'otp_detection',
	SUMMARIZE: 'summarize',
	TRANSLATE: 'translate',
	SMART_REPLY: 'smart_reply',
	COMPOSE: 'compose',
	ASK: 'ask',
	SEARCH: 'search',
	DIGEST: 'digest',
	PRE_SEND: 'pre_send',
	CALENDAR: 'calendar'
};

// 与全仓约定保持一致：0 = 开启，1 = 关闭。
export const aiSwitchConst = {
	OPEN: 0,
	CLOSE: 1
};

export const aiCategoryList = ['security', 'billing', 'notification', 'personal', 'promo', 'spam'];
export const aiPriorityList = ['high', 'normal', 'low'];
export const aiRiskList = ['safe', 'caution', 'danger'];

export const AI_DEFAULT_MODEL = '@cf/meta/llama-3.1-8b-instruct-fast';
export const AI_STREAM_TIMEOUT_MS = 30000;
export const AI_JSON_TIMEOUT_MS = 12000;

// 译文缓存版本：正文清洗规则一变就 +1，让按旧规则翻出来的缓存自动失效。
// v3：正文翻译从「整块替换 textContent」改为「逐文本节点写回」，旧译文会抹掉链接和换行。
export const AI_TRANSLATION_CACHE_VERSION = 3;

export default {
	aiProviderConst,
	aiStatusConst,
	aiActionConst,
	aiSwitchConst,
	aiCategoryList,
	aiPriorityList,
	aiRiskList,
	AI_DEFAULT_MODEL,
	AI_STREAM_TIMEOUT_MS,
	AI_JSON_TIMEOUT_MS
};
