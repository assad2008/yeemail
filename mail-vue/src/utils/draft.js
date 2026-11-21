import { draftAttachmentUpload } from '@/request/draft.js';

// 草稿附件：新附件（有 content）先上传到对象存储，已上传的（有 key）直接保留元数据。
export async function prepareDraftAttachments(attachments) {
    const result = [];
    for (const item of attachments || []) {
        if (!item) continue;

        if (item.key) {
            result.push({
                key: item.key,
                filename: item.filename || 'file',
                size: Number(item.size) || 0,
                contentType: item.contentType || 'application/octet-stream'
            });
            continue;
        }

        if (!item.content) continue;

        const uploaded = await draftAttachmentUpload({
            filename: item.filename || 'file',
            contentType: item.contentType || 'application/octet-stream',
            content: item.content
        });

        result.push({
            key: uploaded.key,
            filename: uploaded.filename,
            size: uploaded.size,
            contentType: uploaded.contentType
        });
    }
    return result;
}
