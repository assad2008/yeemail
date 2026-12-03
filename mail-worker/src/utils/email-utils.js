import { parseHTML } from 'linkedom';

const emailUtils = {

	getDomain(email) {
		if (typeof email !== 'string') return '';
		const parts = email.split('@');
		return parts.length === 2 ? parts[1] : '';
	},

	getName(email) {
		if (typeof email !== 'string') return '';
		const parts = email.trim().split('@');
		return parts.length === 2 ? parts[0] : '';
	},

	getBaseEmail(email) {
		const parts = email.split('@');
		if (parts.length !== 2) return '';
		const localPart = parts[0].split('+')[0];
		return localPart + '@' + parts[1];
	},

	// 统一 Message-ID：去尖括号/空白、转小写，并限制长度。
	normalizeMessageId(value) {
		if (!value) return '';
		return String(value)
			.trim()
			.replace(/^<+/, '')
			.replace(/>+$/, '')
			.split(/\s+/)[0]
			.toLowerCase()
			.slice(0, 255);
	},

	// 会话根：References 的第一个 ID，其次 In-Reply-To、自身 Message-ID；都没有则生成局部唯一值。
	buildThreadKey(email) {
		const refs = email?.references;
		const firstRef = Array.isArray(refs)
			? refs[0]
			: (typeof refs === 'string' ? refs.trim().split(/\s+/)[0] : '');
		const key = this.normalizeMessageId(firstRef)
			|| this.normalizeMessageId(email?.inReplyTo)
			|| this.normalizeMessageId(email?.messageId);
		return key || `local-${crypto.randomUUID()}`;
	},

	// 只保留后续功能需要的邮件头，避免整封 header 写进 D1。
	// 其中 delivered-to / x-forwarded-* / resent-from 等是转发代收用来还原发件人、防环与校验来源的。
	pickHeaders(headers) {
		const wanted = new Set([
			'list-unsubscribe', 'list-unsubscribe-post', 'auto-submitted', 'precedence',
			'x-auto-response-suppress', 'authentication-results', 'received-spf',
			'reply-to', 'return-path', 'message-id', 'references', 'in-reply-to',
			'feedback-id', 'x-mailer', 'content-type',
			'delivered-to', 'x-forwarded-for', 'x-forwarded-to', 'x-original-to',
			'resent-from', 'resent-to', 'x-original-sender', 'original-from',
			'x-cloudmail-forward-hop'
		]);
		const out = {};
		let total = 0;
		for (const header of headers || []) {
			const key = String(header?.key || '').toLowerCase();
			if (!wanted.has(key) || out[key] !== undefined) continue;
			const value = String(header?.value ?? '').slice(0, 1024);
			if (!value) continue;
			if (total + key.length + value.length > 8192) break;
			out[key] = value;
			total += key.length + value.length;
		}
		return JSON.stringify(out);
	},

	formatText(text) {
		if (!text) return ''
		return text
			.split('\n')
			.map(line => {
				return line.replace(/[\u200B-\u200F\uFEFF\u034F\u200B-\u200F\u00A0\u3000\u00AD]/g, '')
					.replace(/\s+/g, ' ')
					.trim();
			})
			.join('\n')
			.replace(/\n{3,}/g, '\n')
			.trim();
	},

	htmlToText(content, { excludeQuotes = false, omissions } = {}) {
		if (!content) return ''
		try {
			const wrappedContent = content.includes('<body')
				? content
				: `<!DOCTYPE html><html><body>${content}</body></html>`;
			const { document } = parseHTML(wrappedContent);
			document.querySelectorAll('style, script, title').forEach(el => el.remove());
			if (excludeQuotes) {
				const remove = el => { if (omissions) omissions.found = true; el.remove(); };
				// Outlook puts the quoted message after the separator, often outside its container.
				let tail = document.querySelector('#divRplyFwdMsg');
				while (tail && tail !== document.body) {
					while (tail.nextSibling) remove(tail.nextSibling);
					tail = tail.parentNode;
				}
				document.querySelectorAll('blockquote, .gmail_quote, .gmail_extra, .yahoo_quoted, [hidden], [aria-hidden="true"], #divRplyFwdMsg').forEach(remove);
				document.querySelectorAll('[style]').forEach(el => {
					if (/display\s*:\s*none|visibility\s*:\s*hidden|font-size\s*:\s*0(?:px|pt|em)?(?:\s*[;!]|$)/i.test(el.getAttribute('style'))) remove(el);
				});
				for (const row of document.querySelectorAll('tr')) {
					const cells = [...row.children];
					if (cells.length === 6 && cells.every(cell => cell.tagName === 'TD' && /^\d$/.test(cell.textContent.normalize('NFKC').trim()))) {
						row.textContent = cells.map(cell => cell.textContent.trim()).join('');
					}
				}
			}
			const text = document.body.innerText;
			return this.formatText(excludeQuotes ? text.normalize('NFKC') : text);
		} catch (e) {
			if (omissions) omissions.found = true;
			console.error(e)
			return ''
		}
	}
};

export default emailUtils;
