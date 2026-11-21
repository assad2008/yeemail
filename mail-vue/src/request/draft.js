import http from '@/axios/index.js';

export function draftList(params) {
    return http.get('/draft/list', { params })
}

export function draftDetail(draftId) {
    return http.get('/draft/detail', { params: { draftId } })
}

export function draftSave(data) {
    return http.post('/draft/save', data, { noMsg: true, timeout: 60 * 1000 })
}

export function draftDelete(draftIds) {
    return http.delete('/draft/delete?draftIds=' + draftIds)
}

export function draftAttachmentUpload(data) {
    return http.post('/draft/attachment', data, { noMsg: true, timeout: 60 * 1000 })
}
