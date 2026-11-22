import emailUtils from './email-utils';

// 服务商目录：前端向导与后端校验共用一份定义，避免两边枚举漂移。
export const FORWARD_PROVIDERS = {
	gmail: { key: 'gmail', label: 'Gmail', color: '#EA4335', domains: ['gmail.com', 'googlemail.com'] },
	qq: { key: 'qq', label: 'QQ 邮箱', color: '#12B7F5', domains: ['qq.com', 'vip.qq.com', 'foxmail.com'] },
	'163': { key: '163', label: '网易 163/126', color: '#D9292E', domains: ['163.com', '126.com', 'yeah.net'] },
	outlook: { key: 'outlook', label: 'Outlook', color: '#0078D4', domains: ['outlook.com', 'hotmail.com', 'live.com', 'msn.com'] },
	icloud: { key: 'icloud', label: 'iCloud', color: '#3693F3', domains: ['icloud.com', 'me.com', 'mac.com'] },
	feishu: { key: 'feishu', label: '飞书', color: '#3370FF', domains: ['feishu.cn', 'larksuite.com', 'feishu.net'] },
	sina: { key: 'sina', label: '新浪邮箱', color: '#E6162D', domains: ['sina.com', 'sina.cn', 'sina.com.cn', 'vip.sina.com', '2008.sina.com'] },
	custom: { key: 'custom', label: '其他邮箱', color: '#409EFF', domains: [] }
};

export const FORWARD_PROVIDER_KEYS = Object.keys(FORWARD_PROVIDERS);

// 本地部分用的小写字母数字表：去掉易混的 0/o/1/l/i 之外仍保留足够熵（8 位约 32^8）。
const TOKEN_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
const TOKEN_LENGTH = 8;

const VERIFY_SENDER_HINT = /(noreply|no-reply|do-not-reply|postmaster|mailer-daemon|system)/i;
const VERIFY_SUBJECT_HINT = /(转发|转发确认|自动转发|确认|验证|forwarding|forward|verification|verify|confirm|confirmation)/i;

function stripTags(value) {
	return String(value || '')
		.replace(/<style[\s\S]*?<\/style>/gi, ' ')
		.replace(/<script[\s\S]*?<\/script>/gi, ' ')
		.replace(/<[^>]+>/g, ' ')
		.replace(/&nbsp;/gi, ' ')
		.replace(/\s+/g, ' ')
		.trim();
}

// 取邮件头第一个同名值（postal-mime 的 key 已统一小写）。
function headerValue(headers, name) {
	const target = String(name || '').toLowerCase();
	for (const header of headers || []) {
		if (String(header?.key || '').toLowerCase() === target) {
			return String(header?.value ?? '');
		}
	}
	return '';
}

function headerValues(headers, name) {
	const target = String(name || '').toLowerCase();
	const list = [];
	for (const header of headers || []) {
		if (String(header?.key || '').toLowerCase() === target) {
			list.push(String(header?.value ?? ''));
		}
	}
	return list;
}

// 从头里解析第一个地址，兼容 "Name <a@b.com>" 与裸地址。
function parseAddress(value) {
	const raw = String(value || '').trim();
	if (!raw) {
		return null;
	}
	const angled = raw.match(/<([^<>@\s]+@[^<>\s]+)>/);
	if (angled) {
		const name = raw.slice(0, angled.index).trim().replace(/^["']|["']$/g, '');
		return { address: angled[1].trim(), name };
	}
	const bare = raw.match(/[^\s,;<>]+@[^\s,;<>]+/);
	if (bare) {
		return { address: bare[0].trim(), name: '' };
	}
	return null;
}

// 确认码：Gmail 是 9 位数字，其他服务商常见 4~12 位；优先取关键词附近的数字。
function extractVerificationCode(text) {
	const source = String(text || '');
	if (!source) {
		return '';
	}

	const keyword = /(code|confirmation|confirm|verification|验证码|确认码|校验码|动态码)/i;
	const keywordIndex = source.search(keyword);
	if (keywordIndex > -1) {
		const window = source.slice(Math.max(0, keywordIndex - 80), keywordIndex + 160);
		const near = window.match(/\b\d{4,12}\b/);
		if (near) {
			return near[0];
		}
	}

	const nine = source.match(/\b\d{9}\b/);
	if (nine) {
		return nine[0];
	}

	const common = source.match(/\b\d{6,8}\b/);
	return common ? common[0] : '';
}

function extractVerificationLink(text, html) {
	const candidates = [];
	const htmlHrefs = String(html || '').match(/href\s*=\s*["']([^"']+)["']/gi) || [];
	for (const href of htmlHrefs) {
		const value = href.replace(/^href\s*=\s*["']|["']$/gi, '');
		if (/^https?:\/\//i.test(value)) {
			candidates.push(value);
		}
	}

	for (const source of [String(text || ''), stripTags(html)]) {
		const matches = source.match(/https?:\/\/[^\s"'<>]+/gi) || [];
		candidates.push(...matches);
	}

	const cleaned = candidates
		.map(item => item.replace(/[),.;]+$/, '').slice(0, 1024))
		.filter(item => item.length > 12);

	if (cleaned.length === 0) {
		return '';
	}

	const preferred = cleaned.find(item => /(mail-settings\.google\.com|confirm|verify|verification|forward|activate|approve)/i.test(item));
	return preferred || cleaned[0];
}

const forwardUtils = {

	emailUtils,
	FORWARD_PROVIDERS,
	FORWARD_PROVIDER_KEYS,

	normalizeProvider(provider) {
		const key = String(provider || '').trim().toLowerCase();
		return FORWARD_PROVIDER_KEYS.includes(key) ? key : '';
	},

	providerLabel(provider) {
		return FORWARD_PROVIDERS[provider]?.label || FORWARD_PROVIDERS.custom.label;
	},

	providerColor(provider) {
		return FORWARD_PROVIDERS[provider]?.color || FORWARD_PROVIDERS.custom.color;
	},

	// 根据原邮箱域名反推服务商，用户没填/填错时用来兜底。
	guessProvider(sourceEmail) {
		const domain = emailUtils.getDomain(String(sourceEmail || '').toLowerCase());
		if (!domain) {
			return '';
		}
		for (const key of FORWARD_PROVIDER_KEYS) {
			if (FORWARD_PROVIDERS[key].domains.includes(domain)) {
				return key;
			}
		}
		return '';
	},

	// 8 位加密随机小写字母数字，不可预测，避免被扫描器猜中后投递垃圾邮件。
	randomToken(length = TOKEN_LENGTH) {
		const bytes = crypto.getRandomValues(new Uint8Array(length));
		let token = '';
		for (const byte of bytes) {
			token += TOKEN_ALPHABET[byte % TOKEN_ALPHABET.length];
		}
		return token;
	},

	buildReceiveEmail(provider, token, domain) {
		return `in-${provider}-${token}@${domain}`;
	},

	// 系统保留前缀：绕过 minEmailPrefix / emailPrefixFilter，但仍要校验唯一性。
	isSystemReceiveEmail(email) {
		return /^in-[a-z0-9]+-[a-z0-9]{6,16}@/i.test(String(email || ''));
	},

	parseAddress,
	headerValue,
	headerValues,

	// 还原真实发件人：代理转发会把 From 改写成用户自己的外部邮箱，
	// 这时依次从 Resent-From / X-Original-Sender / Original-From / Reply-To 里找回来。
	resolveSender({ sourceEmail, fromAddress, fromName, headers }) {
		const source = String(sourceEmail || '').trim().toLowerCase();
		const original = String(fromAddress || '').trim();
		const replyTo = parseAddress(headerValue(headers, 'reply-to'));

		let sendEmail = original;
		let name = fromName || '';
		let restoredFrom = '';

		if (source && original && original.toLowerCase() === source) {
			for (const headerName of ['resent-from', 'x-original-sender', 'original-from']) {
				const candidate = parseAddress(headerValue(headers, headerName));
				if (candidate && candidate.address.toLowerCase() !== source) {
					sendEmail = candidate.address;
					name = candidate.name || name;
					restoredFrom = headerName;
					break;
				}
			}

			if (!restoredFrom && replyTo && replyTo.address.toLowerCase() !== source) {
				sendEmail = replyTo.address;
				name = replyTo.name || name;
				restoredFrom = 'reply-to';
			}
		}

		let reply = replyTo?.address || '';
		if (reply && source && reply.toLowerCase() === source) {
			reply = '';
		}
		if (reply && reply.toLowerCase() === String(sendEmail || '').toLowerCase()) {
			reply = '';
		}

		return {
			sendEmail,
			name,
			replyTo: reply,
			restoredFrom
		};
	},

	// 识别外部邮箱开启转发后发来的「转发确认信」，只在来源处于 pending 时调用。
	detectVerification({ provider, fromAddress, subject, text, html }) {
		const from = String(fromAddress || '').toLowerCase();
		const subjectText = String(subject || '');
		const isGoogleForwarding = /forwarding-noreply@google\.com/.test(from)
			|| (provider === 'gmail' && /(forwarding confirmation|转发确认|confirm forwarding)/i.test(subjectText));

		if (!isGoogleForwarding) {
			const senderHint = VERIFY_SENDER_HINT.test(from);
			const subjectHint = VERIFY_SUBJECT_HINT.test(subjectText);
			if (!senderHint || !subjectHint) {
				return null;
			}
		}

		const plain = stripTags(text || html).slice(0, 20000);
		const rawHtml = String(html || '').slice(0, 200000);

		return {
			provider: isGoogleForwarding ? 'gmail' : (provider || 'custom'),
			code: extractVerificationCode(plain),
			link: extractVerificationLink(plain, rawHtml),
			subject: subjectText.slice(0, 200)
		};
	},

	extractVerificationCode,
	extractVerificationLink,

	// 严格校验：邮件里至少一处提到原邮箱（或其域名），用于过滤直接投递到专属地址的垃圾信。
	matchSourceEmail({ sourceEmail, parsedEmail, headers }) {
		const source = String(sourceEmail || '').trim().toLowerCase();
		if (!source) {
			return false;
		}

		const domain = emailUtils.getDomain(source);
		const haystacks = [];

		for (const headerName of ['delivered-to', 'x-forwarded-for', 'x-forwarded-to', 'x-original-to', 'resent-from', 'return-path', 'received', 'to', 'cc']) {
			haystacks.push(...headerValues(headers, headerName));
		}

		for (const list of [parsedEmail?.to, parsedEmail?.cc, parsedEmail?.bcc]) {
			for (const item of list || []) {
				haystacks.push(String(item?.address || ''));
			}
		}

		const text = haystacks.join('\n').toLowerCase();
		if (!text) {
			return false;
		}

		return text.includes(source) || (!!domain && text.includes(domain));
	},

	// 防循环转发：链路上已经出现过两次以上专属地址，或本系统域名反复出现在 Received 里，直接拒收。
	detectLoop({ headers, receiveEmail, ownDomains }) {
		const receive = String(receiveEmail || '').toLowerCase();
		const domain = emailUtils.getDomain(receive);

		// 正常转发只会在 Delivered-To 里出现一次专属地址；出现两次说明已经在两边来回弹过。
		const deliveredChain = [
			...headerValues(headers, 'delivered-to'),
			...headerValues(headers, 'x-forwarded-to'),
			...headerValues(headers, 'x-original-to')
		].join('\n').toLowerCase();

		if (receive && deliveredChain.split(receive).length - 1 >= 2) {
			return { loop: true, reason: 'duplicate-delivered-to' };
		}

		// 本系统出站转发会打上跳数标记，带回来即说明发生了回环。
		const hopHeader = headerValues(headers, 'x-cloudmail-forward-hop').join('\n').toLowerCase();
		if (receive && hopHeader.includes(receive)) {
			return { loop: true, reason: 'forward-hop-header' };
		}

		if (domain) {
			const received = headerValues(headers, 'received').join('\n').toLowerCase();
			const hits = received.split('@' + domain).length - 1;
			if (hits >= 4) {
				return { loop: true, reason: 'received-chain' };
			}
		}

		const own = (ownDomains || []).map(item => String(item || '').toLowerCase()).filter(Boolean);
		if (own.length > 0) {
			const received = headerValues(headers, 'received').join('\n').toLowerCase();
			for (const item of own) {
				if (received.split('@' + item).length - 1 >= 6) {
					return { loop: true, reason: 'system-domain-loop' };
				}
			}
		}

		return { loop: false, reason: '' };
	},

	// 回信时不该选中代收通道地址：优先 replyAccountId，其次用户主邮箱账号。
	resolveReplyAccountId(source, mainAccountId) {
		const replyAccountId = Number(source?.replyAccountId || 0);
		return replyAccountId > 0 ? replyAccountId : Number(mainAccountId || 0);
	}
};

export default forwardUtils;
