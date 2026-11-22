import http from '@/axios/index.js';

export function emailList(accountId, allReceive, emailId, timeSort, size, type, full, searchParams = {}) {
    const {
        type: searchType,
        text,
        startDate,
        endDate,
        archived,
        labelId,
        unreadOnly,
        starredOnly,
        hasAtt,
        domain,
        thread,
        page
    } = searchParams
    return http.get('/email/list', {
        params: {
            accountId, allReceive, emailId, timeSort, size, type, full,
            searchType, text, startDate, endDate,
            archived, labelId, unreadOnly, starredOnly, hasAtt, domain, thread, page
        }
    })
}

export function emailDelete(payload) {
    if (Array.isArray(payload)) {
        return http.delete('/email/delete?emailIds=' + payload.join(','))
    }
    if (typeof payload === 'number' || typeof payload === 'string') {
        return http.delete('/email/delete?emailIds=' + payload)
    }
    const params = new URLSearchParams()
    if (payload?.emailIds?.length) params.set('emailIds', payload.emailIds.join(','))
    if (payload?.threadKeys?.length) params.set('threadKeys', payload.threadKeys.join(','))
    return http.delete('/email/delete?' + params.toString())
}

export function emailLatest(emailId, accountId, allReceive) {
    return http.get('/email/latest', {params: {emailId, accountId, allReceive}, noMsg: true, timeout: 35 * 1000})
}

export function emailDetail(emailId) {
    return http.get('/email/detail', {params: {emailId}, noMsg: true})
}

export function emailRaw(emailId, deleted = false) {
    return http.get('/email/raw', {params: {emailId, deleted: deleted ? 1 : undefined}, responseType: 'blob', noMsg: true})
}

// 附件在线预览：后端只对 PDF / 纯文本内联返回。
export function emailAttPreview(attId) {
    return http.get('/email/attPreview', {params: {attId}, responseType: 'blob', noMsg: true})
}

export function emailTrashList(emailId, size, full, page) {
    return http.get('/email/trashList', {params: {emailId, size, full, page}})
}

export function emailTrashRestore(emailIds) {
    return http.put('/email/trashRestore', {emailIds})
}

export function emailTrashDelete(emailIds) {
    return http.delete('/email/trashDelete?emailIds=' + emailIds)
}

export function emailTrashClear() {
    return http.delete('/email/trashClear')
}

export function emailThread(threadKey) {
    return http.get('/email/thread', {params: {threadKey}, noMsg: true})
}

// unread 不传或传 1 表示标已读，传 0 表示标未读。
export function emailRead(payload, unread) {
    const data = Array.isArray(payload) ? { emailIds: payload } : { ...payload }
    return http.put('/email/read', { ...data, unread })
}

export function emailReadByThread(threadKeys, unread) {
    return http.put('/email/read', {threadKeys, unread})
}

export function emailArchive(payload) {
    return http.put('/email/archive', payload)
}

export function emailUnreadCount() {
    return http.get('/email/unreadCount', {noMsg: true})
}

export function emailSend(form,progress) {
    return http.post('/email/send', form,{
        onUploadProgress: (e) => {
            progress(e)
        },
        noMsg: true
    })
}
