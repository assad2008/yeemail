import PostalMime from 'postal-mime';
import emailService from '../service/email-service';
import accountService from '../service/account-service';
import settingService from '../service/setting-service';
import attService from '../service/att-service';
import constant from '../const/constant';
import fileUtils from '../utils/file-utils';
import { emailConst, accountConst, forwardSourceConst, isDel, settingConst } from '../const/entity-const';
import emailUtils from '../utils/email-utils';
import forwardUtils from '../utils/forward-utils';
import roleService from '../service/role-service';
import userService from '../service/user-service';
import telegramService from '../service/telegram-service';
import aiService from '../service/ai-service';
import webhookService from '../service/webhook-service';
import ruleService from '../service/rule-service';
import forwardSourceService from '../service/forward-source-service';
import r2Service from '../service/r2-service';
import otpSmsService from '../service/otp-sms-service';
import { notifyForwardVerifyWs, notifyMailWs } from '../websocket/notify';

// TG 推送与 AI 摘要的竞速窗口：小模型通常 1~2 秒内返回，超时不阻塞通知。
const TG_AI_WAIT_MS = 2500;

function sleep(ms) {
	return new Promise(resolve => setTimeout(resolve, ms));
}

export async function email(message, env, ctx) {

	try {

		const {
			receive,
			tgChatId,
			tgBotStatus,
			forwardStatus,
			forwardEmail,
			webhookStatus,
			webhookUrl,
			webhookRetry,
			webhookSecret,
			ruleEmail,
			ruleType,
			r2Domain,
			noRecipient,
			blackSubject,
			blackContent,
			blackFrom,
			aiCode,
			aiCodeFilter
		} = await settingService.query({ env });

		if (receive === settingConst.receive.CLOSE) {
			message.setReject('Service suspended');
			return;
		}

		const rawBuffer = await new Response(message.raw).arrayBuffer();
		const email = await PostalMime.parse(rawBuffer);


		const blockFlag = checkBlock(blackSubject, blackContent, blackFrom, email);

		if (blockFlag) {
			message.setReject('Message rejected');
			return;
		}

		let account = await accountService.selectByEmailIncludeDel({ env: env }, message.to);

		if (!account) {
			const baseEmail = emailUtils.getBaseEmail(message.to);
			if (baseEmail && baseEmail !== message.to) {
				account = await accountService.selectByEmailIncludeDel({ env: env }, baseEmail);
			}
		}

		if (!account && noRecipient === settingConst.noRecipient.CLOSE) {
			message.setReject('Recipient not found');
			return;
		}

		let userRow = {}

		if (account) {
			 userRow = await userService.selectByIdIncludeDel({ env: env }, account.userId);
		}

		if (account && userRow.email !== env.admin) {

			let { banEmail, availDomain } = await roleService.selectByUserId({ env: env }, account.userId);

			if (!roleService.hasAvailDomainPerm(availDomain, message.to)) {
				message.setReject('The recipient is not authorized to use this domain.');
				return;
			}

			if(roleService.isBanEmail(banEmail, email.from?.address || '')) {
				message.setReject('The recipient is disabled from receiving emails.');
				return;
			}

		}


		if (!email.to) {
			email.to = [{ address: message.to, name: emailUtils.getName(message.to)}]
		}

		// 转发式代收：kind = 1 的账号是代收通道，需要额外的状态检查、防环与来源校验。
		let forwardSource = null;
		let forwardVerification = null;

		if (account && Number(account.kind) === accountConst.kind.FORWARD) {
			forwardSource = await forwardSourceService.selectByAccountId({ env }, account.accountId);

			// 来源已删除/暂停：静默丢弃而非 setReject。Gmail/QQ 等对连续 5xx 退信会自动关闭转发，
			// 一旦被外部停转，用户还得再去外部邮箱重新开启，体验更差。
			if (!forwardSource) {
				console.warn('代收来源不存在，静默丢弃:', message.to);
				return;
			}

			if (forwardSource.status === forwardSourceConst.status.PAUSED) {
				console.warn('代收来源已暂停，静默丢弃:', forwardSource.receiveEmail);
				return;
			}

			const loop = forwardUtils.detectLoop({
				headers: email.headers,
				receiveEmail: forwardSource.receiveEmail,
				ownDomains: env.domain || []
			});

			if (loop.loop) {
				console.warn(`代收邮件命中防环规则(${loop.reason})，丢弃:`, forwardSource.receiveEmail);
				return;
			}

			// 严格校验默认关闭；开启后拒绝直接投递到专属地址的非转发垃圾信。
			if (Number(forwardSource.strictMatch) === forwardSourceConst.strictMatch.OPEN
				&& !forwardUtils.matchSourceEmail({
					sourceEmail: forwardSource.sourceEmail,
					parsedEmail: email,
					headers: email.headers
				})) {
				message.setReject('Forwarding source mismatch');
				return;
			}

			// 只有 pending 状态才需要找「转发确认信」。
			if (forwardSource.status === forwardSourceConst.status.PENDING) {
				forwardVerification = forwardUtils.detectVerification({
					provider: forwardSource.provider,
					fromAddress: email.from?.address || '',
					subject: email.subject,
					text: email.text,
					html: email.html
				});
			}
		}

		const toName = email.to.find(item => item.address === message.to)?.name || '';
		// 只用确定性正则，毫秒级返回；需要模型的部分在落库后异步跑。
		const code = aiService.extractCode(email, { aiCode, aiCodeFilter });

		// 代收时还原真实发件人：标准转发里 email.from 就是原始发件人，
		// 少数代理转发会改写成用户自己的外部邮箱，需要从 Resent-From / Reply-To 找回来。
		const rawFromAddress = email.from?.address || '';
		const forwardSender = forwardSource
			? forwardUtils.resolveSender({
				sourceEmail: forwardSource.sourceEmail,
				fromAddress: rawFromAddress,
				fromName: email.from?.name,
				headers: email.headers
			})
			: null;

		const fromAddress = forwardSender ? forwardSender.sendEmail : rawFromAddress;
		const fromName = forwardSender?.name || email.from?.name || emailUtils.getName(fromAddress);

		const params = {
			toEmail: message.to,
			toName: toName,
			sendEmail: fromAddress,
			name: fromName,
			senderEmail: message.from || '',
			subject: email.subject,
			code,
			content: email.html,
			text: email.text,
			cc: email.cc ? JSON.stringify(email.cc) : '[]',
			bcc: email.bcc ? JSON.stringify(email.bcc) : '[]',
			recipient: JSON.stringify(email.to),
			replyTo: forwardSender?.replyTo || '',
			inReplyTo: email.inReplyTo,
			relation: email.references,
			messageId: email.messageId,
			threadKey: emailUtils.buildThreadKey(email),
			headers: emailUtils.pickHeaders(email.headers),
			userId: account ? account.userId : 0,
			accountId: account ? account.accountId : 0,
			isDel: isDel.DELETE,
			status: emailConst.status.SAVING
		};

		const attachments = [];
		const cidAttachments = [];

		for (let item of email.attachments) {
			let attachment = { ...item };
			attachment.key = constant.ATTACHMENT_PREFIX + await fileUtils.getBuffHash(attachment.content) + fileUtils.getExtFileName(item.filename);
			attachment.size = item.content.length ?? item.content.byteLength;
			attachments.push(attachment);
			if (attachment.contentId) {
				cidAttachments.push(attachment);
			}
		}

		let emailRow = await emailService.receive({ env }, params, cidAttachments, r2Domain);

		// 可选：原始 MIME 落对象存储，供导出/审计；受 raw_email_days 控制。
		const rawDays = Number(env.raw_email_days);
		const MAX_RAW_BYTES = 25 * 1024 * 1024;
		if (rawDays > 0 && rawBuffer.byteLength > 0 && rawBuffer.byteLength <= MAX_RAW_BYTES) {
			try {
				const rawKey = `raw/${emailRow.emailId}.eml`;
				await r2Service.putObj({ env }, rawKey, rawBuffer, {
					contentType: 'message/rfc822',
					cacheControl: 'private, no-store'
				});
				const updated = await emailService.setRaw({ env }, emailRow.emailId, rawKey, rawBuffer.byteLength);
				if (updated) {
					emailRow = updated;
				}
			} catch (e) {
				console.error('原始邮件存储失败:', e);
			}
		}

		attachments.forEach(attachment => {
			attachment.emailId = emailRow.emailId;
			attachment.userId = emailRow.userId;
			attachment.accountId = emailRow.accountId;
		});

		try {
			if (attachments.length > 0) {
				await attService.addAtt({ env }, attachments);
			}
		} catch (e) {
			console.error(e);
		}

		let smsCompletion;
		if (account && userRow?.email === env.admin) {
			try {
				smsCompletion = await otpSmsService.completeInbound(env, { forwardSource, account, user: userRow, message, mail: email, row: emailRow });
			} catch {
				console.error('验证码短信任务登记失败');
			}
		}
		emailRow = smsCompletion?.row ?? await emailService.completeReceive({ env }, account ? emailConst.status.RECEIVE : emailConst.status.NOONE, emailRow.emailId);
		if (smsCompletion?.key) {
			ctx.waitUntil(otpSmsService.process(env, smsCompletion.key).catch(() => console.error('验证码短信任务处理失败')));
		}

		// 代收来源：更新统计、识别确认信、可选自动打标签。
		if (forwardSource) {
			try {
				await forwardSourceService.afterReceive({ env }, forwardSource, {
					emailRow,
					verification: forwardVerification
				});
				await forwardSourceService.attachAutoLabel({ env }, forwardSource, emailRow);
			} catch (e) {
				console.error('代收来源统计更新失败:', e);
			}

			if (forwardVerification) {
				notifyForwardVerifyWs(env, ctx, {
					userId: forwardSource.userId,
					sourceId: forwardSource.sourceId,
					accountId: forwardSource.accountId,
					emailId: emailRow.emailId,
					verification: forwardVerification
				});
			}
		}

		// 用户规则：转发 / 软删除 / 标已读；失败不影响收信主流程。
		// 代收邮件要跳过「转发回原外部邮箱」，否则会形成 A → Cloud Mail → A 的邮件风暴。
		if (emailRow.userId) {
			const ruleResult = await ruleService.applyToIncoming({ env }, message, emailRow, email, params.headers, {
				excludeForward: forwardSource?.sourceEmail ? [forwardSource.sourceEmail] : []
			});
			if (ruleResult?.emailRow) {
				emailRow = ruleResult.emailRow;
			}
		}

		// 有账号才推个人收件箱；无人收件（无 account / userId=0）只推全部邮件。
		notifyMailWs(env, ctx, emailRow);

		// 入站 AI 异步分析：收信主流程不等模型；TG 推送再用竞速拿摘要。
		// Resolve as soon as the shared model result is validated, before summary indexing and notifications.
		let onOtp;
		const otpResult = smsCompletion?.detectKey ? new Promise(resolve => { onOtp = resolve; }) : null;
		const aiTask = aiService.scheduleInbound({ env }, ctx, {
			onOtp,
			emailRow,
			email,
			headersJson: params.headers
		});

		if (otpResult) {
			aiTask.then(onOtp, () => onOtp(null));
			ctx.waitUntil(otpSmsService.inspectPending(env, smsCompletion.detectKey, otpResult)
				.catch(() => console.error('验证码辅助识别失败')));
		}

		if (ruleType === settingConst.ruleType.RULE) {
			if (!emailService.matchForwardRule({
				ruleEmail,
				userEmail: userRow?.email
			})) {
				return;
			}
		}

		//转发到TG：最多等 2.5 秒 AI 摘要，超时先按原内容推送，AI 后台继续跑。
		if (tgBotStatus === settingConst.tgBotStatus.OPEN && tgChatId) {
			const aiMeta = await Promise.race([aiTask, sleep(TG_AI_WAIT_MS).then(() => null)]);
			await telegramService.sendEmailToBot({ env }, emailRow, aiMeta)
		}

		//转发到其他邮箱
		if (forwardStatus === settingConst.forwardStatus.OPEN && forwardEmail) {

			const emails = forwardEmail.split(',');

			await Promise.all(emails.map(async email => {

				// 出站防环：目标正好是这个代收源的原邮箱时直接跳过，避免回环转发风暴。
				if (forwardSource?.sourceEmail && String(email).trim().toLowerCase() === forwardSource.sourceEmail.toLowerCase()) {
					console.warn(`跳过回环转发目标 ${email}（来源 ${forwardSource.sourceEmail}）`);
					return;
				}

				try {
					await message.forward(email);
				} catch (e) {
					console.error(`转发邮箱 ${email} 失败：`, e);
				}

			}));

		}

		//转发到 Webhook
		if (webhookStatus === settingConst.webhookStatus.OPEN && webhookUrl) {
			await webhookService.sendEmail({ env }, emailRow, webhookUrl, webhookRetry, webhookSecret);
		}

	} catch (e) {
		console.error('邮件接收异常: ', e);
		throw e
	}
}

function checkBlock(blackSubjectStr, blackContentStr, blackFromStr, email) {

	// 空项必须过滤：任何一个 '' 都会让 includes('') 恒为 true，把全站邮件拒收。
	const blackFromList = blackFromStr ? blackFromStr.split(',').map(item => item.trim()).filter(Boolean) : []
	const blackContentList = blackContentStr ? blackContentStr.split(',').map(item => item.trim()).filter(Boolean) : []
	const blackSubjectList = blackSubjectStr ? blackSubjectStr.split(',').map(item => item.trim()).filter(Boolean) : []

	for (const blackSubject of blackSubjectList) {
		if (email.subject?.includes(blackSubject)) {
			return true
		}
	}

	for (const blackContent of blackContentList) {
		if (email.html?.includes(blackContent) || email.text?.includes(blackContent)) {
			return true
		}
	}

	// 没有 From 的退信/DSN 不能在这里崩掉整个收信流程。
	const fromAddress = email.from?.address || '';

	if (fromAddress) {
		for (const blackFrom of blackFromList) {
			if (fromAddress === blackFrom || emailUtils.getDomain(fromAddress) === blackFrom) {
				return true
			}
		}
	}

	return false

}
