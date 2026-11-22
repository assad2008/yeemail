// 信头值一律去掉 CR/LF，防止通过显示名 / Message-ID / Content-Type 注入额外信头。
function sanitizeHeaderValue(value) {
	return String(value ?? '').replace(/[\r\n]+/g, ' ').trim();
}

function encodeMimeWord(value = '') {
	const text = sanitizeHeaderValue(value);
	if (!text || /^[\x20-\x7E]*$/.test(text)) {
		return text;
	}
	const bytes = new TextEncoder().encode(text);
	let binary = '';
	for (let i = 0; i < bytes.length; i += 0x8000) {
		binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
	}
	return `=?UTF-8?B?${btoa(binary)}?=`;
}

function formatAddressList(list) {
	return (list || []).map(item => {
		if (typeof item === 'string') {
			return item;
		}
		return formatMailbox(item.address || item.email, item.name);
	}).filter(Boolean);
}

function formatMailbox(address, name) {
	if (!address) {
		return '';
	}

	const safeName = sanitizeHeaderValue(name);

	if (!safeName || safeName === address) {
		return address;
	}
	const encoded = encodeMimeWord(safeName);
	if (encoded.startsWith('=?')) {
		return `${encoded} <${address}>`;
	}
	if (/[()<>[\]:;@\\,"]/.test(safeName)) {
		return `"${safeName.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}" <${address}>`;
	}
	return `${encoded} <${address}>`;
}

function toBase64Body(content) {
	const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : new Uint8Array(content);
	let binary = '';
	for (let i = 0; i < bytes.length; i += 0x8000) {
		binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
	}
	return btoa(binary).replace(/.{1,76}/g, '$&\r\n').replace(/\r\n$/, '');
}

function mimePart(contentType, body, extraHeaders = []) {
	return [
		`Content-Type: ${sanitizeHeaderValue(contentType) || 'application/octet-stream'}`,
		'Content-Transfer-Encoding: base64',
		...extraHeaders,
		'',
		toBase64Body(body)
	].join('\r\n');
}

function filenameParam(filename = 'file') {
	const safeName = sanitizeHeaderValue(filename) || 'file';

	if (/^[\x20-\x7E]*$/.test(safeName) && !/["\\]/.test(safeName)) {
		return `filename="${safeName}"`;
	}
	return `filename*=UTF-8''${encodeURIComponent(safeName)}`;
}

const forwardMime = {

	// 信头 To 用 params.receiveEmail，调用方把已验证地址作为信封收件人传入。
	build(params) {
		const recipients = formatAddressList(params.receiveEmail);
		const cc = formatAddressList(params.ccEmail);
		const headers = [
			`From: ${formatMailbox(params.accountEmail, params.name)}`,
			`To: ${recipients.join(', ')}`,
			...(cc.length > 0 ? [`Cc: ${cc.join(', ')}`] : []),
			`Subject: ${encodeMimeWord(params.subject || '')}`,
			'MIME-Version: 1.0'
		];
		if (params.sendType === 'reply' && params.messageId) {
			// Message-ID 来自被回复邮件的原始信头，必须去换行后再写入。
			const messageId = sanitizeHeaderValue(params.messageId);
			headers.push(`In-Reply-To: ${messageId}`, `References: ${messageId}`);
		}

		const alt = `alt_${crypto.randomUUID().replace(/-/g, '')}`;
		const alternative = [
			`--${alt}`,
			mimePart('text/plain; charset=UTF-8', params.text || ''),
			...(params.html ? [`--${alt}`, mimePart('text/html; charset=UTF-8', params.html)] : []),
			`--${alt}--`,
			''
		].join('\r\n');
		const attachments = params.attachments || [];

		if (attachments.length === 0) {
			headers.push(`Content-Type: multipart/alternative; boundary="${alt}"`);
			return `${headers.join('\r\n')}\r\n\r\n${alternative}`;
		}

		const mixed = `mix_${crypto.randomUUID().replace(/-/g, '')}`;
		headers.push(`Content-Type: multipart/mixed; boundary="${mixed}"`);
		const parts = [
			`--${mixed}`,
			`Content-Type: multipart/alternative; boundary="${alt}"`,
			'',
			alternative.replace(/\r\n$/, '')
		];
		for (const attachment of attachments) {
			const disposition = sanitizeHeaderValue(attachment.disposition) || 'attachment';
			const extra = [`Content-Disposition: ${disposition}; ${filenameParam(attachment.filename)}`];
			if (attachment.contentId) {
				extra.push(`Content-ID: <${sanitizeHeaderValue(attachment.contentId)}>`);
			}
			parts.push(`--${mixed}`, mimePart(attachment.type || 'application/octet-stream', attachment.content, extra));
		}
		parts.push(`--${mixed}--`, '');
		return `${headers.join('\r\n')}\r\n\r\n${parts.join('\r\n')}`;
	},

	async send(binding, params, envelopeTo) {
		const { EmailMessage } = await import('cloudflare:email');
		const message = new EmailMessage(params.accountEmail, envelopeTo, this.build(params));
		const result = await binding.send(message);
		return { data: { id: result?.messageId } };
	}

};

export default forwardMime;
