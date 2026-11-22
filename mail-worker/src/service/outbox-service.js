import orm from '../entity/orm';
import outbox from '../entity/outbox';
import { and, asc, eq, inArray, lte, sql } from 'drizzle-orm';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
dayjs.extend(utc);
import BizError from '../error/biz-error';
import { t } from '../i18n/i18n';
import emailService from './email-service';
import accountService from './account-service';
import constant from '../const/constant';
import { chunkForBind } from '../lib/d1-limit';

const MAX_CONTENT = 1_000_000;
const MAX_PAYLOAD = 1_500_000;
const MAX_ATTACHMENTS = 10;
const DUE_LIMIT = 5;
const RETRY_BACKOFF_MINUTES = [1, 5, 15];

function text(value, maxLength = 500) {
	return String(value ?? '').trim().slice(0, maxLength);
}

function parseArray(value) {
	if (Array.isArray(value)) {
		return value.map(item => String(item ?? '').trim()).filter(Boolean).slice(0, 100);
	}
	return [];
}

function parseAttachments(value) {
	if (!Array.isArray(value)) {
		return [];
	}
	return value.slice(0, MAX_ATTACHMENTS)
		.map(item => ({
			key: text(item?.key, 300),
			filename: text(item?.filename, 200),
			size: Number(item?.size) || 0,
			contentType: text(item?.contentType, 100) || 'application/octet-stream'
		}))
		.filter(item => item.key.startsWith(constant.ATTACHMENT_PREFIX));
}

function parseJson(value, fallback) {
	try {
		return JSON.parse(value);
	} catch (e) {
		return fallback;
	}
}

// 数据库里的时间统一是 UTC；没有时区后缀的字符串按 UTC 解析，避免本地时区偏差。
function parseScheduledAt(value) {
	const raw = String(value ?? '').trim();
	if (!raw) {
		return null;
	}
	if (/[zZ]$|[+-]\d{2}:?\d{2}$/.test(raw)) {
		return dayjs(raw);
	}
	return dayjs(`${raw.replace(' ', 'T')}Z`);
}

function summary(row) {
	return {
		outboxId: row.outboxId,
		accountId: row.accountId,
		status: row.status,
		subject: row.subject,
		recipient: parseJson(row.recipient, []),
		scheduledAt: row.scheduledAt,
		nextAttemptAt: row.nextAttemptAt,
		attempts: row.attempts,
		maxAttempts: row.maxAttempts,
		lastError: row.lastError,
		createTime: row.createTime,
		updateTime: row.updateTime
	};
}

const outboxService = {

	async schedule(c, params, userId) {
		const scheduled = parseScheduledAt(params.scheduledAt);
		if (!scheduled || !scheduled.isValid()) {
			throw new BizError(t('outboxInvalidTime'));
		}

		const now = dayjs();
		if (scheduled.isBefore(now.subtract(60, 'second')) || scheduled.isAfter(now.add(365, 'day'))) {
			throw new BizError(t('outboxTimeRange'));
		}

		const content = String(params.content ?? '');
		if (content.length > MAX_CONTENT) {
			throw new BizError(t('outboxTooLarge'));
		}

		const payload = {
			accountId: Number(params.accountId) || 0,
			name: text(params.name, 100),
			sendType: text(params.sendType, 20),
			emailId: Number(params.emailId) || 0,
			receiveEmail: parseArray(params.receiveEmail),
			ccEmail: parseArray(params.ccEmail),
			bccEmail: parseArray(params.bccEmail),
			subject: text(params.subject, 500),
			content,
			text: String(params.text ?? '').slice(0, 200000),
			manyType: params.manyType === 'divide' ? 'divide' : 'together',
			attachments: parseAttachments(params.attachments)
		};

		if (payload.receiveEmail.length === 0) {
			throw new BizError(t('emptyEmail'));
		}

		const accountRow = await accountService.selectById(c, payload.accountId);
		if (!accountRow || accountRow.userId !== userId) {
			throw new BizError(t('senderAccountNotExist'));
		}

		const payloadText = JSON.stringify(payload);
		if (payloadText.length > MAX_PAYLOAD) {
			throw new BizError(t('outboxTooLarge'));
		}

		const scheduledAt = scheduled.utc().format('YYYY-MM-DD HH:mm:ss');
		const row = await orm(c).insert(outbox).values({
			userId,
			accountId: payload.accountId,
			status: 'pending',
			subject: payload.subject,
			recipient: JSON.stringify(payload.receiveEmail),
			scheduledAt,
			nextAttemptAt: scheduledAt,
			attempts: 0,
			maxAttempts: 3,
			payload: payloadText
		}).returning().get();

		return summary(row);
	},

	async list(c, params, userId) {
		let size = Number(params.size);
		if (!Number.isInteger(size) || size <= 0) {
			size = 50;
		}
		if (size > 100) {
			size = 100;
		}

		const rows = await orm(c).select({
			outboxId: outbox.outboxId,
			accountId: outbox.accountId,
			status: outbox.status,
			subject: outbox.subject,
			recipient: outbox.recipient,
			scheduledAt: outbox.scheduledAt,
			nextAttemptAt: outbox.nextAttemptAt,
			attempts: outbox.attempts,
			maxAttempts: outbox.maxAttempts,
			lastError: outbox.lastError,
			createTime: outbox.createTime,
			updateTime: outbox.updateTime
		}).from(outbox)
			.where(eq(outbox.userId, userId))
			.orderBy(asc(outbox.scheduledAt), asc(outbox.outboxId))
			.limit(size)
			.all();

		return rows.map(summary);
	},

	async remove(c, params, userId) {
		const ids = String(params.outboxIds || '')
			.split(',')
			.map(Number)
			.filter(id => Number.isInteger(id) && id > 0)
			.slice(0, 100);

		if (ids.length === 0) {
			return;
		}

		// userId + outboxIds + 2 个 status，按 100 上限分片删除。
		for (const chunk of chunkForBind(ids, 1, 3)) {
			await orm(c).delete(outbox).where(and(
				eq(outbox.userId, userId),
				inArray(outbox.outboxId, chunk),
				inArray(outbox.status, ['pending', 'failed'])
			)).run();
		}
	},

	async retry(c, params, userId) {
		const outboxId = Number(params.outboxId);
		if (!Number.isInteger(outboxId) || outboxId <= 0) {
			throw new BizError(t('notExistData'));
		}

		const now = dayjs().utc().format('YYYY-MM-DD HH:mm:ss');
		const updated = await orm(c).update(outbox).set({
			status: 'pending',
			attempts: 0,
			nextAttemptAt: now,
			lastError: '',
			updateTime: sql`CURRENT_TIMESTAMP`
		}).where(and(
			eq(outbox.userId, userId),
			eq(outbox.outboxId, outboxId),
			eq(outbox.status, 'failed')
		)).returning().get();

		if (!updated) {
			throw new BizError(t('outboxNotRetryable'));
		}

		return summary(updated);
	},

	// cron 每分钟调用：处理到期的定时/重试任务。
	async processDue(c) {
		const now = dayjs().utc();
		const nowText = now.format('YYYY-MM-DD HH:mm:ss');
		const staleText = now.subtract(10, 'minute').format('YYYY-MM-DD HH:mm:ss');

		// 并发/异常退出的任务 10 分钟后恢复，避免永久卡在 sending。
		await orm(c).update(outbox).set({
			status: 'pending',
			nextAttemptAt: nowText,
			updateTime: sql`CURRENT_TIMESTAMP`
		}).where(and(
			eq(outbox.status, 'sending'),
			lte(outbox.updateTime, staleText)
		)).run();

		const due = await orm(c).select().from(outbox).where(and(
			eq(outbox.status, 'pending'),
			lte(outbox.nextAttemptAt, nowText)
		)).orderBy(asc(outbox.nextAttemptAt), asc(outbox.outboxId)).limit(DUE_LIMIT).all();

		for (const job of due) {
			const claimed = await orm(c).update(outbox).set({
				status: 'sending',
				updateTime: sql`CURRENT_TIMESTAMP`
			}).where(and(
				eq(outbox.outboxId, job.outboxId),
				eq(outbox.status, 'pending')
			)).returning().get();

			if (!claimed) {
				continue;
			}

			try {
				const result = await emailService.send(c, parseJson(job.payload, {}), job.userId);
				const emailList = Array.isArray(result) ? result : (result?.emails || []);
				const failedRecipients = Array.isArray(result?.failedRecipients) ? result.failedRecipients : [];

				if (failedRecipients.length > 0) {
					await orm(c).update(outbox).set({
						status: 'failed',
						lastError: `partial: ${failedRecipients.join(',')}`.slice(0, 1000),
						result: JSON.stringify(emailList.map(item => item.emailId)),
						updateTime: sql`CURRENT_TIMESTAMP`
					}).where(eq(outbox.outboxId, job.outboxId)).run();
					continue;
				}

				await orm(c).update(outbox).set({
					status: 'sent',
					result: JSON.stringify(emailList.map(item => item.emailId)),
					lastError: '',
					updateTime: sql`CURRENT_TIMESTAMP`
				}).where(eq(outbox.outboxId, job.outboxId)).run();
			} catch (e) {
				const attempts = (job.attempts || 0) + 1;
				const maxAttempts = job.maxAttempts || 3;
				const retry = attempts < maxAttempts;
				const delay = RETRY_BACKOFF_MINUTES[Math.min(attempts - 1, RETRY_BACKOFF_MINUTES.length - 1)];

				await orm(c).update(outbox).set({
					status: retry ? 'pending' : 'failed',
					attempts,
					nextAttemptAt: retry
						? now.add(delay, 'minute').format('YYYY-MM-DD HH:mm:ss')
						: job.nextAttemptAt,
					lastError: String(e?.message || e).slice(0, 1000),
					updateTime: sql`CURRENT_TIMESTAMP`
				}).where(eq(outbox.outboxId, job.outboxId)).run();
			}
		}
	}
};

export default outboxService;
