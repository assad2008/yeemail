import { aiCategoryList, aiPriorityList, aiRiskList } from '../../const/ai-const';

const CODE_INTENT = /(验证码|校验码|动态码|安全码|确认码|verification code|security code|passcode|one[-\s]?time (?:code|password)|login code|auth(?:entication)? code|\botp\b)/i;

const CODE_PATTERNS = [
	/(?:验证码|校验码|动态码|安全码|确认码|verification code|security code|passcode|one[-\s]?time code|login code|auth(?:entication)? code|otp)[\s\S]{0,12}?([A-Za-z0-9]{4,8})(?![A-Za-z0-9])/i,
	/([A-Za-z0-9]{4,8})(?![A-Za-z0-9])[\s\S]{0,24}?(?:验证码|verification code|security code|passcode|login code)/i
];

const URL_LIKE = /https?:\/\/[^\s<>"'）)】\]]+/gi;
const HREF_LIKE = /href\s*=\s*["']([^"']+)["']/gi;
const TRAILING_PUNCTUATION = /[.,;:!?）)\]】'"]+$/;

const ENTITIES_LIMIT = {
	amount: 32,
	due_date: 32,
	tracking_no: 64
};

function decodeEntities(text) {
	return String(text || '')
		.replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
			const code = Number.parseInt(hex, 16);
			return Number.isInteger(code) ? String.fromCodePoint(code) : _;
		})
		.replace(/&#(\d+);/g, (_, dec) => {
			const code = Number(dec);
			return Number.isInteger(code) ? String.fromCodePoint(code) : _;
		})
		.replace(/&quot;/gi, '"')
		.replace(/&#39;/g, "'")
		.replace(/&lt;/gi, '<')
		.replace(/&gt;/gi, '>')
		.replace(/&amp;/gi, '&');
}

export function stripTags(text) {
	return String(text || '')
		.replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
		.replace(/<[^>]*>/g, ' ');
}

function normalizeWhitespace(text) {
	return String(text || '').replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim();
}

function normalizeUrl(value) {
	const cleaned = decodeEntities(value).trim().replace(TRAILING_PUNCTUATION, '');
	if (!cleaned || cleaned.length > 2048) {
		return '';
	}
	try {
		const url = new URL(cleaned);
		if (url.protocol !== 'https:') {
			return '';
		}
		return `${url.origin.toLowerCase()}${url.pathname}${url.search}`;
	} catch {
		return '';
	}
}

// 小模型经常把 JSON 包在 ```json 里，或在前后加解释文字。
export function parseStrictJson(raw) {
	if (raw && typeof raw === 'object') {
		return raw;
	}
	const text = String(raw || '').trim();
	if (!text) {
		return null;
	}

	const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
	const candidate = (fenced ? fenced[1] : text).trim();

	try {
		return JSON.parse(candidate);
	} catch {
		// 继续尝试截取最外层对象
	}

	const start = candidate.indexOf('{');
	const end = candidate.lastIndexOf('}');
	if (start !== -1 && end > start) {
		try {
			return JSON.parse(candidate.slice(start, end + 1));
		} catch {
			return null;
		}
	}
	return null;
}

// 中英混排兜底估算：中文按 1.5 token/字，其余按 4 字符/token。
export function estimateTokens(text = '') {
	const value = String(text || '');
	if (!value) {
		return 0;
	}
	let cjk = 0;
	let other = 0;
	for (const ch of value) {
		const code = ch.codePointAt(0);
		if ((code >= 0x3000 && code <= 0x303F)
			|| (code >= 0x3040 && code <= 0x30FF)
			|| (code >= 0x3400 && code <= 0x4DBF)
			|| (code >= 0x4E00 && code <= 0x9FFF)
			|| (code >= 0xAC00 && code <= 0xD7AF)
			|| (code >= 0xF900 && code <= 0xFAFF)) {
			cjk += 1;
		} else {
			other += 1;
		}
	}
	return Math.ceil(cjk * 1.5 + other / 4);
}

// 纯数字且落在年份区间的一律不是验证码。
function looksLikeYear(code) {
	return /^\d{4}$/.test(code) && Number(code) >= 2020 && Number(code) <= 2035;
}

export function normalizeOtp(code) {
	const value = String(code || '').trim().replace(/\s+/g, '');
	if (!/^[A-Za-z0-9]{4,8}$/.test(value)) {
		return '';
	}
	if (looksLikeYear(value)) {
		return '';
	}
	return value;
}

// 确定性正则提取：命中即用，不再等模型；失败交给后续 AI 兜底。
export function extractCodeRegex(subject = '', body = '') {
	const source = `${subject}\n${body || ''}`.slice(0, 8000);
	if (!CODE_INTENT.test(source)) {
		return '';
	}
	for (const pattern of CODE_PATTERNS) {
		const match = source.match(pattern);
		if (!match) {
			continue;
		}
		const code = normalizeOtp(match[1]);
		// 验证码几乎都含数字；纯字母串更像正文单词，直接放过。
		if (code && /\d/.test(code)) {
			return code;
		}
	}
	return '';
}

// 从已存储的 headers JSON 里解析 SPF/DKIM/DMARC，喂给模型做上下文。
export function parseAuthSummary(headers) {
	let source = headers;
	if (typeof source === 'string') {
		try {
			source = JSON.parse(source);
		} catch {
			source = {};
		}
	}
	if (!source || typeof source !== 'object') {
		return '';
	}

	const raw = [
		source['authentication-results'],
		source['received-spf'],
		source['arc-authentication-results']
	].filter(Boolean).join(' ; ');

	if (!raw) {
		return '';
	}

	const parts = [];
	for (const key of ['spf', 'dkim', 'dmarc']) {
		const match = String(raw).match(new RegExp(`${key}\\s*=\\s*([a-z]+)`, 'i'));
		if (match) {
			parts.push(`${key}=${match[1].toLowerCase()}`);
		}
	}
	return parts.join('; ').slice(0, 120);
}

function collectLinks({ html = '', text = '' }) {
	const links = new Set();
	const htmlText = String(html || '');
	for (const match of htmlText.matchAll(HREF_LIKE)) {
		const normalized = normalizeUrl(match[1]);
		if (normalized) {
			links.add(normalized);
		}
	}
	const plainText = String(text || '');
	for (const match of plainText.matchAll(URL_LIKE)) {
		const normalized = normalizeUrl(match[0]);
		if (normalized) {
			links.add(normalized);
		}
	}
	return links;
}

function senderDomain(fromAddress = '') {
	const value = String(fromAddress || '').trim().toLowerCase();
	const at = value.lastIndexOf('@');
	return at > 0 ? value.slice(at + 1) : '';
}

function isSameSite(host, domain) {
	if (!host || !domain) {
		return true;
	}
	if (host === domain) {
		return true;
	}
	return host.endsWith(`.${domain}`) || domain.endsWith(`.${host}`);
}

// 快捷登录链接二次核验：必须是 https，且链接必须能在原文里找到。
export function verifyMagicLink(link, context = {}) {
	const normalized = normalizeUrl(link);
	if (!normalized) {
		return { ok: false, link: '' };
	}
	const candidates = collectLinks(context);
	return { ok: candidates.has(normalized), link: normalized };
}

export function isCrossDomainLink(link, fromAddress = '') {
	const domain = senderDomain(fromAddress);
	if (!domain) {
		return false;
	}
	let host = '';
	try {
		host = new URL(link).hostname.toLowerCase();
	} catch {
		return false;
	}
	return !isSameSite(host, domain);
}

function sanitizeSummary(value) {
	const text = normalizeWhitespace(stripTags(value)).replace(/^["'“”‘’\-•\s]+/, '');
	return text.slice(0, 120);
}

function sanitizeReason(value) {
	return normalizeWhitespace(stripTags(value)).slice(0, 80);
}

function sanitizeEntities(value) {
	const source = value && typeof value === 'object' ? value : {};
	const result = {};
	for (const [key, limit] of Object.entries(ENTITIES_LIMIT)) {
		const raw = source[key];
		if (raw == null) {
			continue;
		}
		const text = normalizeWhitespace(stripTags(raw)).slice(0, limit);
		if (text) {
			result[key] = text;
		}
	}
	return result;
}

// 模型输出一律视为不可信：枚举白名单、长度截断、链接回溯、验证码意图校验。
export function sanitizeInboundResult(raw, context = {}) {
	const source = raw && typeof raw === 'object' ? raw : {};

	const category = aiCategoryList.includes(String(source.category || '').toLowerCase())
		? String(source.category).toLowerCase()
		: 'notification';

	const priority = aiPriorityList.includes(String(source.priority || '').toLowerCase())
		? String(source.priority).toLowerCase()
		: 'normal';

	const risk = aiRiskList.includes(String(source.phishing_risk || '').toLowerCase())
		? String(source.phishing_risk).toLowerCase()
		: 'safe';

	let otp = normalizeOtp(source.otp_code);
	const intentText = `${context.subject || ''} ${context.bodyText || ''}`.slice(0, 8000);
	if (otp && category !== 'security' && !CODE_INTENT.test(intentText)) {
		otp = '';
	}

	const verified = verifyMagicLink(source.magic_link, context);

	return {
		summary: sanitizeSummary(source.summary),
		category,
		priority,
		otpCode: otp,
		magicLink: verified.ok ? verified.link : '',
		magicLinkCrossDomain: verified.ok
			? (isCrossDomainLink(verified.link, context.fromAddress) ? 1 : 0)
			: 0,
		entities: sanitizeEntities(source.entities),
		phishingRisk: risk,
		phishingReason: risk === 'safe' ? '' : sanitizeReason(source.phishing_reason)
	};
}

// 快捷回复：最多 3 条、去重、限长，去掉模型可能加的编号/引号。
export function sanitizeReplies(raw) {
	const source = raw && typeof raw === 'object' ? raw : {};
	const list = Array.isArray(source.replies)
		? source.replies
		: (Array.isArray(raw) ? raw : []);

	const seen = new Set();
	const replies = [];
	for (const item of list) {
		const text = normalizeWhitespace(stripTags(item))
			// 去掉标签替换成空格后留在中文标点前的多余空格。
			.replace(/\s+([，。！？；：、）】》])/g, '$1')
			.replace(/^["'“”‘’]+|["'“”‘’]+$/g, '')
			.replace(/^(?:\d+[.、)]\s*|[-*•]\s*)/, '')
			.trim()
			.slice(0, 60);
		if (!text || seen.has(text)) {
			continue;
		}
		seen.add(text);
		replies.push(text);
		if (replies.length >= 3) {
			break;
		}
	}
	return replies;
}

const SEARCH_TYPES = ['subject', 'content', 'sender', 'senderAddress', 'recipientAddress'];
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function validDate(value) {
	if (!DATE_PATTERN.test(value)) {
		return '';
	}
	const time = Date.parse(`${value}T00:00:00Z`);
	if (!Number.isFinite(time)) {
		return '';
	}
	const year = Number(value.slice(0, 4));
	const maxYear = new Date().getUTCFullYear() + 2;
	return year >= 2000 && year <= maxYear ? value : '';
}

// NL-to-filter：只接受现有查询参数的白名单字段，绝不生成 SQL。
export function sanitizeSearchFilters(raw) {
	const source = raw && typeof raw === 'object' ? raw : {};

	const text = normalizeWhitespace(stripTags(source.text)).slice(0, 100);
	const searchType = SEARCH_TYPES.includes(String(source.searchType || ''))
		? String(source.searchType)
		: 'subject';

	let startDate = validDate(String(source.startDate || '').trim());
	let endDate = validDate(String(source.endDate || '').trim());
	if (startDate && endDate && startDate > endDate) {
		[startDate, endDate] = [endDate, startDate];
	}

	const flag = value => (Number(value) === 1 ? 1 : 0);
	const domain = String(source.domain || '')
		.trim()
		.replace(/^@+/, '')
		.toLowerCase()
		.slice(0, 100);
	const safeDomain = /^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain) ? domain : '';

	const archivedRaw = source.archived;
	const archived = Number(archivedRaw) === 1
		? 1
		: (Number(archivedRaw) === 0 && archivedRaw !== '' && archivedRaw != null ? 0 : '');

	const tags = (Array.isArray(source.tags) ? source.tags : [])
		.map(item => normalizeWhitespace(stripTags(item)).slice(0, 24))
		.filter(Boolean)
		.slice(0, 5);

	return {
		text,
		searchType,
		startDate,
		endDate,
		hasAtt: flag(source.hasAtt),
		unreadOnly: flag(source.unreadOnly),
		starredOnly: flag(source.starredOnly),
		domain: safeDomain,
		archived,
		tags
	};
}

const PRE_SEND_TYPES = ['missing_attachment', 'tone', 'placeholder', 'sensitive', 'other'];
const PRE_SEND_SEVERITIES = ['error', 'warning'];
const PRE_SEND_TONES = ['formal', 'friendly', 'neutral'];

function tidyCjkSpaces(text) {
	// 标签被替换成空格后，中文之间的多余空格要去掉。
	return String(text || '').replace(/([\u3400-\u9FFF\uF900-\uFAFF])\s+(?=[\u3400-\u9FFF\uF900-\uFAFF])/g, '$1');
}

export function sanitizePreSendResult(raw) {
	const source = raw && typeof raw === 'object' ? raw : {};
	const issues = [];
	for (const item of Array.isArray(source.issues) ? source.issues.slice(0, 8) : []) {
		const type = PRE_SEND_TYPES.includes(String(item?.type || '')) ? String(item.type) : 'other';
		const severity = PRE_SEND_SEVERITIES.includes(String(item?.severity || '')) ? String(item.severity) : 'warning';
		const message = normalizeWhitespace(tidyCjkSpaces(stripTags(item?.message))).slice(0, 60);
		if (message) {
			issues.push({ type, severity, message });
		}
	}
	const tone = PRE_SEND_TONES.includes(String(source.tone || '')) ? String(source.tone) : 'neutral';
	return { issues, tone };
}

const EVENT_START_PATTERN = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2})?$/;

function validEventTime(value) {
	const text = String(value || '').trim();
	if (!EVENT_START_PATTERN.test(text)) {
		return '';
	}
	return Number.isFinite(Date.parse(text.endsWith('Z') ? text : `${text}Z`)) ? text : '';
}

export function sanitizeEventResult(raw) {
	const source = raw && typeof raw === 'object' ? raw : {};
	const start = validEventTime(source.start);
	if (!start) {
		return { title: '', start: '', end: '', allDay: false, location: '', description: '' };
	}

	let end = validEventTime(source.end);
	if (end && end < start) {
		end = '';
	}

	return {
		title: normalizeWhitespace(stripTags(source.title)).slice(0, 60),
		start,
		end,
		allDay: Boolean(source.allDay),
		location: normalizeWhitespace(stripTags(source.location)).slice(0, 80),
		description: normalizeWhitespace(stripTags(source.description)).slice(0, 300)
	};
}

export function sanitizeDigest(text) {
	const value = String(text || '')
		.replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
		.replace(/<[^>]*>/g, ' ')
		.replace(/[ \t]+/g, ' ')
		.replace(/\n{3,}/g, '\n\n')
		.trim();
	return value.slice(0, 1000);
}

export default {
	parseStrictJson,
	estimateTokens,
	normalizeOtp,
	extractCodeRegex,
	parseAuthSummary,
	verifyMagicLink,
	isCrossDomainLink,
	sanitizeInboundResult,
	sanitizeReplies,
	sanitizeSearchFilters,
	sanitizePreSendResult,
	sanitizeEventResult,
	sanitizeDigest,
	stripTags
};
