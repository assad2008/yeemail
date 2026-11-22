import orm from '../entity/orm';
import { att } from '../entity/att';
import { and, eq, isNull, inArray, desc } from 'drizzle-orm';
import r2Service from './r2-service';
import constant from '../const/constant';
import fileUtils from '../utils/file-utils';
import { attConst } from '../const/entity-const';
import { parseHTML } from 'linkedom';
import { v4 as uuidv4 } from 'uuid';
import domainUtils from '../utils/domain-uitls';
import settingService from "./setting-service";
import proxyService from './proxy-service';
import { ATT_CACHE_CONTROL, isDangerousAttType, isSafeInlineAtt } from '../utils/att-headers';
import BizError from '../error/biz-error';
import { t } from '../i18n/i18n';
import { chunkForBind } from '../lib/d1-limit';

const MAX_RESOLVE_ATTACHMENT_BYTES = 10 * 1024 * 1024;
const MAX_RESOLVE_TOTAL_BYTES = 25 * 1024 * 1024;

// removeAttByField 的字段名 → Drizzle 列，避免把字段名拼进 SQL。
const ATT_FIELD_COLUMNS = {
	user_id: att.userId,
	email_id: att.emailId,
	account_id: att.accountId
};

// 客户端只允许引用内容寻址的附件对象（attachments/<hash>[.ext]）。
// 必须挡住 raw/<id>.eml（原始邮件）、KV 业务键（setting:、auth-uid:、public_key:）与路径穿越。
// 附件 key 按内容哈希生成，同一文件多人共用同一个 key，因此无法按 userId 做排他归属校验。
function normalizeAttachmentKey(key) {
	if (typeof key !== 'string') {
		return null;
	}

	const value = key.trim();
	if (!value || value.length > 300 || !value.startsWith(constant.ATTACHMENT_PREFIX)) {
		return null;
	}

	const rest = value.slice(constant.ATTACHMENT_PREFIX.length);
	if (!rest || rest.startsWith('.') || rest.includes('..') || rest.includes('/')
		|| rest.includes('\\') || rest.includes('\0') || /[\r\n]/.test(rest)) {
		return null;
	}

	return value;
}

const attService = {

	// 草稿附件只保存对象存储 key，真正发送前按 key 取回并转成 base64。
	async resolveAttachments(c, attachments) {
		const list = Array.isArray(attachments) ? attachments : [];
		const result = [];
		let total = 0;

		for (const item of list) {
			if (!item) {
				continue;
			}
			if (item.content) {
				result.push(item);
				total += Math.floor(String(item.content).length * 3 / 4);
				continue;
			}
			if (!item.key) {
				continue;
			}

			const key = normalizeAttachmentKey(item.key);
			if (!key) {
				throw new BizError(t('attachmentExpired'));
			}

			const obj = await r2Service.getObj(c, key);
			if (!obj || typeof obj.arrayBuffer !== 'function') {
				throw new BizError(t('attachmentExpired'));
			}

			const buffer = await obj.arrayBuffer();
			const size = buffer.byteLength;
			if (size === 0) {
				throw new BizError(t('attachmentExpired'));
			}
			if (size > MAX_RESOLVE_ATTACHMENT_BYTES) {
				throw new BizError(t('attachmentTooLarge'));
			}
			total += size;
			if (total > MAX_RESOLVE_TOTAL_BYTES) {
				throw new BizError(t('attachmentTotalTooLarge'));
			}

			result.push({
				...item,
				key,
				content: fileUtils.uint8ArrayToBase64(new Uint8Array(buffer)),
				size
			});
		}

		return result;
	},

	async addAtt(c, attachments) {

		for (let attachment of attachments) {

			let metadate = {
				contentType: isDangerousAttType(attachment.mimeType)
					? 'application/octet-stream'
					: attachment.mimeType,
			}

			if (attachment.contentId) {
				metadate.cacheControl = ATT_CACHE_CONTROL
				metadate.contentDisposition = isSafeInlineAtt(attachment.mimeType)
					? `inline;filename=${attachment.filename}`
					: `attachment;filename=${attachment.filename}`
			} else {
				metadate.contentDisposition = `attachment;filename=${attachment.filename}`
			}

			await r2Service.putObj(c, attachment.key, attachment.content, metadate);

		}

		await orm(c).insert(att).values(attachments).run();
	},

	list(c, params, userId) {
		const { emailId } = params;

		return orm(c).select().from(att).where(
			and(
				eq(att.emailId, emailId),
				eq(att.userId, userId),
				eq(att.type, attConst.type.ATT),
				isNull(att.contentId)
			)
		).all();
	},

	async toImageUrlHtml(c, content) {

		const { r2Domain } = await settingService.query(c);

		const { document } = parseHTML(content);

		const images = Array.from(document.querySelectorAll('img'));

		let imageDataList = [];

		for (const img of images) {

			//邮件正文base64图片转cid附件
			const src = img.getAttribute('src');
			if (src && src.startsWith('data:image')) {
				const file = fileUtils.base64ToFile(src);
				const buff = await file.arrayBuffer();
				const cid = uuidv4().replace(/-/g, '');
				const key = constant.ATTACHMENT_PREFIX + await fileUtils.getBuffHash(buff) + fileUtils.getExtFileName(file.name);

				img.setAttribute('src', 'cid:' + cid);

				const attData = {};
				attData.key = key;
				attData.filename = file.name;
				attData.mimeType = file.type;
				attData.size = file.size;
				attData.buff = buff;
				attData.content = fileUtils.base64ToDataStr(src);
				attData.contentId = cid;

				imageDataList.push(attData);
			}

			// TinyMCE 可能把路径收成 ../attachments 或 /attachments
			const proxyUrl = proxyService.fromProxyPath(src);
			if (proxyUrl) {
				img.setAttribute('src', proxyUrl);
			}

			const attKey = this.fromAttSrc(src);
			const ossDomain = domainUtils.toOssDomain(r2Domain);
			const fromOss = ossDomain && src && src.startsWith(ossDomain);

			//邮件正文站内图片转cid附件
			if (fromOss || attKey) {

				// 只接受合法的附件对象 key，避免正文里的 src 指向 raw/ 或 KV 业务键。
				const key = normalizeAttachmentKey(attKey || (fromOss ? src.replace(ossDomain + '/', '') : ''));

				if (key) {
					const cid = uuidv4().replace(/-/g, '')
					img.setAttribute('src', 'cid:' + cid);

					imageDataList.push({
						key,
						contentId: cid,
						type: attConst.type.EMBED
					});
				}

			}

			const hasInlineWidth = img.hasAttribute('width');
			const style = img.getAttribute('style') || '';
			const hasStyleWidth = /(^|\s)width\s*:\s*[^;]+/.test(style);

			if (!hasInlineWidth && !hasStyleWidth) {
				const newStyle = (style ? style.trim().replace(/;$/, '') + '; ' : '') + 'max-width: 100%;';
				img.setAttribute('style', newStyle);
			}
		}

		//查询已有内嵌url图片信息
		const keys = [...new Set(imageDataList.filter(item => !item.content).map(item => item.key))];
		const dbImageList  = await this.selectOneByKeys(c, keys);

		//设置给当前附件
		await Promise.all(imageDataList.map(async image => {
			if (image.content) {
				return;
			}

			const dbImage = dbImageList.find(dbImage => image.key === dbImage.key);
			if (!dbImage) {
				return;
			}

			image.size = dbImage.size;
			image.filename = dbImage.filename;
			image.mimeType = dbImage.mimeType;
			image.contentType = dbImage.mimeType;

			const obj = await r2Service.getObj(c, image.key);
			if (!obj) {
				return;
			}

			image.content = obj instanceof ArrayBuffer ? obj : await obj.arrayBuffer();
		}))

		imageDataList = imageDataList.filter(image => image.content);

		return { imageDataList, html: document.toString() };
	},

	async saveSendAtt(c, attList, userId, accountId, emailId) {

		const attDataList = [];

		for (let att of attList) {
			att.buff = fileUtils.base64ToUint8Array(att.content);
			att.key = constant.ATTACHMENT_PREFIX + await fileUtils.getBuffHash(att.buff) + fileUtils.getExtFileName(att.filename);
			const attData = { userId, accountId, emailId };
			attData.key = att.key;
			attData.size = att.buff.length;
			attData.filename = att.filename;
			attData.mimeType = att.type;
			attData.type = attConst.type.ATT;
			attDataList.push(attData);
		}

		await orm(c).insert(att).values(attDataList).run();

		for (let att of attList) {
			await r2Service.putObj(c, att.key, att.buff, {
				contentType: att.type,
				contentDisposition: `attachment;filename=${att.filename}`
			});
		}

	},

	async saveArticleAtt(c, attDataList, userId, accountId, emailId) {

		for (let attData of attDataList) {
			attData.userId = userId;
			attData.emailId = emailId;
			attData.accountId = accountId;
			attData.type = attConst.type.EMBED;
			if (!attData.buff) {
				continue;
			}
			await r2Service.putObj(c, attData.key, attData.buff, {
				contentType: isDangerousAttType(attData.mimeType)
					? 'application/octet-stream'
					: attData.mimeType,
				cacheControl: ATT_CACHE_CONTROL,
				contentDisposition: isSafeInlineAtt(attData.mimeType)
					? `inline;filename=${attData.filename}`
					: `attachment;filename=${attData.filename}`
			});
			delete attData.buff;
		}

		await orm(c).insert(att).values(attDataList).run();

	},

	async removeByUserIds(c, userIds) {
		await this.removeAttByField(c, 'user_id', userIds);
	},

	async removeByEmailIds(c, emailIds) {
		await this.removeAttByField(c, 'email_id', emailIds);
	},

	selectByEmailIds(c, emailIds) {
		return orm(c).select().from(att).where(
			and(
				inArray(att.emailId, emailIds),
				eq(att.type, attConst.type.ATT)
			))
			.all();
	},

	// 站内投递时连内嵌图（EMBED）一起复制，否则发件人删信会连带删掉图片对象，收件人破图。
	selectAllByEmailIds(c, emailIds) {
		const ids = (Array.isArray(emailIds) ? emailIds : [])
			.map(Number)
			.filter(id => Number.isInteger(id) && id > 0);

		if (ids.length === 0) {
			return [];
		}

		return orm(c).select().from(att).where(inArray(att.emailId, ids)).all();
	},

	async removeAttByField(c, fieldName, fieldValues) {

		const column = ATT_FIELD_COLUMNS[fieldName];
		const values = (Array.isArray(fieldValues) ? fieldValues : [])
			.map(Number)
			.filter(value => Number.isInteger(value) && value > 0);

		if (!column || values.length === 0) {
			return;
		}

		// 先收集这批记录引用的 key（去重），再删记录；同一邮件挂两份相同附件也能正确回收。
		const affectedKeys = new Set();

		for (const chunk of chunkForBind(values, 1)) {
			const rows = await orm(c).select({ key: att.key }).from(att)
				.where(inArray(column, chunk))
				.all();

			for (const row of rows) {
				if (row.key) {
					affectedKeys.add(row.key);
				}
			}

			await orm(c).delete(att).where(inArray(column, chunk)).run();
		}

		if (affectedKeys.size === 0) {
			return;
		}

		// 记录删完再看：仍被其它行引用的 key 不能删对象存储，否则会把别人的附件删坏。
		const stillReferenced = new Set();

		for (const chunk of chunkForBind([...affectedKeys], 1)) {
			const rows = await orm(c).select({ key: att.key }).from(att)
				.where(inArray(att.key, chunk))
				.all();

			for (const row of rows) {
				if (row.key) {
					stillReferenced.add(row.key);
				}
			}
		}

		const orphanKeys = [...affectedKeys].filter(key => !stillReferenced.has(key));

		if (orphanKeys.length === 0) {
			return;
		}

		try {
			await this.batchDelete(c, orphanKeys);
		} catch (e) {
			console.error('删除附件文件失败：', e);
		}
	},

	async batchDelete(c, keys) {
		if (!keys.length) return;

		const BATCH_SIZE = 1000;

		for (let i = 0; i < keys.length; i += BATCH_SIZE) {
			const batch = keys.slice(i, i + BATCH_SIZE);
			await r2Service.delete(c, batch);
		}

	},

	async removeByAccountId(c, accountId) {
		await this.removeAttByField(c, "account_id", [accountId])
	},

	selectOneByKeys(c, keys) {
		if (!keys || keys.length === 0) {
			return []
		}
		return orm(c).select().from(att).where(inArray(att.key, keys)).orderBy(desc(att.attId)).groupBy(att.key).all();
	},

	// 附件预览：校验归属后返回原对象，供 PDF / 文本在线预览。
	async previewInfo(c, params, userId) {
		const attId = Number(params.attId);
		if (!Number.isInteger(attId) || attId <= 0) {
			throw new BizError(t('notExistData'));
		}

		const row = await orm(c).select().from(att).where(
			and(
				eq(att.attId, attId),
				eq(att.userId, userId)
			)
		).get();

		if (!row?.key) {
			throw new BizError(t('notExistData'));
		}

		const obj = await r2Service.getObj(c, row.key);
		if (!obj) {
			throw new BizError(t('notExistData'));
		}

		return { row, obj };
	},

	// 只允许浏览器安全内联渲染的类型；其它类型一律按下载返回，避免 HTML/SVG 在本站执行。
	previewMime(row) {
		const mime = String(row?.mimeType || '').toLowerCase();
		if (mime === 'application/pdf') {
			return 'application/pdf';
		}
		if (['text/plain', 'text/csv', 'text/markdown', 'application/json', 'text/json'].includes(mime)) {
			return mime.startsWith('text/') ? `${mime}; charset=utf-8` : mime;
		}

		const ext = String(row?.filename || '').split('.').pop().toLowerCase();
		if (ext === 'pdf') {
			return 'application/pdf';
		}
		if (['txt', 'log', 'md', 'csv', 'json', 'yml', 'yaml', 'ini', 'conf', 'xml'].includes(ext)) {
			return 'text/plain; charset=utf-8';
		}

		return '';
	},

	// attachments/、/attachments/、../attachments/ 都收成存储 key。
	fromAttSrc(src) {
		if (!src) {
			return null;
		}
		const marker = 'attachments/';
		const idx = String(src).indexOf(marker);
		if (idx === -1) {
			return null;
		}
		return String(src).slice(idx);
	}
};

export default attService;
