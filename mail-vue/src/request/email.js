import http from '@/axios/index.js';

export function emailList(accountId, allReceive, emailId, timeSort, size, type, full, searchParams = {}) {
    const {type: searchType, text, startDate, endDate} = searchParams
    return http.get('/email/list', {params: {accountId, allReceive, emailId, timeSort, size, type, full, searchType, text, startDate, endDate}})
}

export function emailDelete(emailIds) {
    return http.delete('/email/delete?emailIds=' + emailIds)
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

export function emailTrashList(emailId, size, full) {
    return http.get('/email/trashList', {params: {emailId, size, full}})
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

export function emailRead(emailIds) {
    return http.put('/email/read', {emailIds})
}

export function emailSend(form,progress) {
    return http.post('/email/send', form,{
        onUploadProgress: (e) => {
            progress(e)
        },
        noMsg: true
    })
}
