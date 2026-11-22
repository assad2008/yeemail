import orm from '../entity/orm';
import draft from '../entity/draft';
import { and, desc, eq, inArray, sql, getTableColumns } from 'drizzle-orm';
import BizError from '../error/biz-error';
import { t } from '../i18n/i18n';
import fileUtils from '../utils/file-utils';
import r2Service from './r2-service';
import constant from '../const/constant';
import { chunkForBind } from '../lib/d1-limit';

const MAX_CONTENT = 1_000_000;
const MAX_TEXT = 200_000;
const MAX_SUBJECT = 500;
const MAX_ADDRESSES = 100;
const MAX_ATTACHMENTS = 10;
const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
const MAX_CLIENT_ID = 64;

// 列表不返回正文/纯文本，避免多封大草稿一次传输；打开时走 detail。
const draftListColumns = Object.fromEntries(
	Object.entries(getTableColumns(draft)).filter(([key]) => key !== 'content' && key !== 'text')
);

function parseArray(value) {
	if (Array.isArray(value)) {
		return value
			.map(item => String(item ?? '').trim())
			.filter(Boolean)
			.slice(0, MAX_ADDRESSES);
	}
	if (typeof value === 'string') {
		try {
			return parseArray(JSON.parse(value));
		} catch (e) {
			return [];
		}
	}
	return [];
}

function parseAttachments(value) {
	let list = value;
	if (typeof list === 'string') {
		try {
			list = JSON.parse(list);
		} catch (e) {
			list = [];
		}
	}
	if (!Array.isArray(list)) {
		return [];
	}
	return list.slice(0, MAX_ATTACHMENTS)
		.map(item => ({
			key: String(item?.key || '').trim(),
			filename: String(item?.filename || '').slice(0, 200),
			size: Number(item?.size) || 0,
			contentType: String(item?.contentType || 'application/octet-stream').slice(0, 100)
		}))
		.filter(item => item.key.startsWith(constant.ATTACHMENT_PREFIX));
}

function safeHeaderFilename(filename) {
	const ascii = String(filename || 'file')
		.replace(/[^\x20-\x7E]/g, '_')
		.replace(/["\\\r\n]/g, '')
		.trim();
	return ascii || 'file';
}

function toDto(row) {
	return {
		...row,
		receiveEmail: parseArray(row.receiveEmail),
		ccEmail: parseArray(row.ccEmail),
		bccEmail: parseArray(row.bccEmail),
		attachments: parseAttachments(row.attachments)
	};
}

const draftService = {

	async list(c, params, userId) {
		let size = Number(params.size);
		if (!Number.isInteger(size) || size <= 0) {
			size = 50;
		}
		if (size > 100) {
			size = 100;
		}

		const list = await orm(c).select(draftListColumns).from(draft)
			.where(eq(draft.userId, userId))
			.orderBy(desc(draft.updateTime), desc(draft.draftId))
			.limit(size)
			.all();

		return list.map(toDto);
	},

	async detail(c, params, userId) {
		const draftId = Number(params.draftId);
		if (!Number.isInteger(draftId) || draftId <= 0) {
			throw new BizError(t('notExistData'));
		}

		const row = await orm(c).select().from(draft)
			.where(and(eq(draft.userId, userId), eq(draft.draftId, draftId)))
			.get();

		if (!row) {
			throw new BizError(t('notExistData'));
		}
		return toDto(row);
	},

	async save(c, params, userId) {
		const draftId = Number(params.draftId) || 0;
		const clientId = String(params.clientId || '').trim().slice(0, MAX_CLIENT_ID);

		let existing = null;
		if (draftId) {
			existing = await orm(c).select().from(draft)
				.where(and(eq(draft.userId, userId), eq(draft.draftId, draftId)))
				.get();
		}
		if (!existing && clientId) {
			existing = await orm(c).select().from(draft)
				.where(and(
					eq(draft.userId, userId),
					sql`${draft.clientId} = ${clientId}`
				))
				.get();
		}

		const content = params.content !== undefined
			? String(params.content ?? '')
			: (existing?.content ?? '');
		if (content.length > MAX_CONTENT) {
			throw new BizError(t('draftTooLarge'));
		}

		const text = params.text !== undefined
			? String(params.text ?? '').slice(0, MAX_TEXT)
			: (existing?.text ?? '');
		const subject = params.subject !== undefined
			? String(params.subject ?? '').slice(0, MAX_SUBJECT)
			: (existing?.subject ?? '');

		const values = {
			userId,
			clientId: clientId || existing?.clientId || `srv-${crypto.randomUUID()}`,
			accountId: params.accountId !== undefined
				? (Number(params.accountId) || 0)
				: (existing?.accountId ?? 0),
			receiveEmail: params.receiveEmail !== undefined
				? JSON.stringify(parseArray(params.receiveEmail))
				: (existing?.receiveEmail ?? '[]'),
			ccEmail: params.ccEmail !== undefined
				? JSON.stringify(parseArray(params.ccEmail))
				: (existing?.ccEmail ?? '[]'),
			bccEmail: params.bccEmail !== undefined
				? JSON.stringify(parseArray(params.bccEmail))
				: (existing?.bccEmail ?? '[]'),
			subject,
			content,
			text,
			manyType: params.manyType !== undefined
				? (String(params.manyType) === 'divide' ? 'divide' : 'together')
				: (existing?.manyType ?? 'together'),
			sendType: params.sendType !== undefined
				? String(params.sendType ?? '').slice(0, 20)
				: (existing?.sendType ?? ''),
			replyEmailId: params.replyEmailId !== undefined
				? (Number(params.replyEmailId) || 0)
				: (existing?.replyEmailId ?? 0),
			attachments: params.attachments !== undefined
				? JSON.stringify(parseAttachments(params.attachments))
				: (existing?.attachments ?? '[]')
		};

		if (existing) {
			const updated = await orm(c).update(draft).set({
				...values,
				updateTime: sql`CURRENT_TIMESTAMP`
			}).where(and(
				eq(draft.userId, userId),
				eq(draft.draftId, existing.draftId)
			)).returning().get();
			return toDto(updated);
		}

		const inserted = await orm(c).insert(draft).values(values).returning().get();
		return toDto(inserted);
	},

	async remove(c, params, userId) {
		const draftIds = String(params.draftIds || '')
			.split(',')
			.map(Number)
			.filter(id => Number.isInteger(id) && id > 0)
			.slice(0, 100);

		if (draftIds.length === 0) {
			return;
		}

		// userId + draftIds 同一条语句，按 100 上限分片删除。
		for (const chunk of chunkForBind(draftIds, 1, 1)) {
			await orm(c).delete(draft).where(and(
				eq(draft.userId, userId),
				inArray(draft.draftId, chunk)
			)).run();
		}
	},

	// 草稿附件上传到对象存储，草稿只保存 key/文件名/大小，避免 D1 存大字段。
	async uploadAttachment(c, params, userId) {
		const filename = String(params.filename || 'file').trim().slice(0, 200) || 'file';
		const contentType = String(params.contentType || 'application/octet-stream').slice(0, 100);
		const raw = fileUtils.base64ToDataStr(String(params.content || ''));
		if (!raw) {
			throw new BizError(t('draftAttachmentEmpty'));
		}

		let bytes;
		try {
			bytes = fileUtils.base64ToUint8Array(raw);
		} catch (e) {
			throw new BizError(t('draftAttachmentEmpty'));
		}

		if (bytes.length === 0) {
			throw new BizError(t('draftAttachmentEmpty'));
		}
		if (bytes.length > MAX_ATTACHMENT_BYTES) {
			throw new BizError(t('draftAttachmentTooLarge'));
		}

		const key = constant.ATTACHMENT_PREFIX
			+ await fileUtils.getBuffHash(bytes)
			+ fileUtils.getExtFileName(filename);

		await r2Service.putObj(c, key, bytes, {
			contentType,
			contentDisposition: `attachment;filename="${safeHeaderFilename(filename)}"`
		});

		return {
			key,
			filename,
			size: bytes.length,
			contentType
		};
	}
};

export default draftService;
