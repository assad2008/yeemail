import emailUtils from '../utils/email-utils';

const TELEGRAM_MESSAGE_LIMIT = 3500;
const TRUNCATED_SUFFIX = '...';

// Telegram HTML 模式必须转义 & < >，否则摘要里一个 & 就会让 sendMessage 直接 400。
function escapeHtml(text = '') {
	return String(text)
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;');
}

function truncateText(text, maxLength) {
	if (!text || text.length <= maxLength) {
		return text || '';
	}

	if (maxLength <= TRUNCATED_SUFFIX.length) {
		return TRUNCATED_SUFFIX.slice(0, maxLength);
	}

	return text.slice(0, maxLength - TRUNCATED_SUFFIX.length) + TRUNCATED_SUFFIX;
}

export default function emailMsgTemplate(email, tgMsgTo, tgMsgFrom, tgMsgText, aiMeta) {

	let template = `<b>${escapeHtml(email.subject || '')}</b>`;

	// AI 摘要与风险提示放在最前面，手机弹窗不用展开就能看到重点。
	const summary = String(aiMeta?.summary || '').trim();
	if (summary) {
		template += `\n\n✨ ${escapeHtml(summary)}`;
	}

	const risk = String(aiMeta?.phishingRisk || 'safe');
	if (risk === 'caution' || risk === 'danger') {
		const reason = String(aiMeta?.phishingReason || '').trim();
		const label = risk === 'danger' ? '高风险邮件' : '可疑邮件';
		template += `\n\n⚠️ ${label}${reason ? `：${escapeHtml(reason)}` : ''}`;
	}

	// email.code 已由正则写入时，下面还有可复制的按钮，不用重复一行。
	if (aiMeta?.otpCode && !email.code) {
		template += `\n\n🔑 ${escapeHtml(aiMeta.otpCode)}`;
	}

	if (tgMsgFrom === 'only-name') {
		template += `

From\u200B：${escapeHtml(email.name || '')}`
	}

	if (tgMsgFrom === 'show') {
		template += `

From\u200B：${escapeHtml(email.name || '')}  &lt;${escapeHtml(email.sendEmail || '')}&gt;`
	}

	if (tgMsgTo === 'show') {
		template += `

To：\u200B${escapeHtml(email.toEmail || '')}`
	}

	const text = escapeHtml(emailUtils.formatText(email.text) || emailUtils.htmlToText(email.content));

	if (tgMsgText === 'show') {
		const prefix = `${template}

`;
		const maxTextLength = Math.max(0, TELEGRAM_MESSAGE_LIMIT - prefix.length);
		template += `

${truncateText(text, maxTextLength)}`
	}

	return template;

}
