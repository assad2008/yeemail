import http from '@/axios/index.js'

export function forwardSourceList() {
    return http.get('/forwardSource/list')
}

export function forwardSourceCreate(data) {
    return http.post('/forwardSource/create', data)
}

export function forwardSourceUpdate(data) {
    return http.put('/forwardSource/update', data)
}

export function forwardSourceResetAddress(sourceId, domain) {
    return http.post('/forwardSource/resetAddress', {sourceId, domain})
}

export function forwardSourceMarkActive(sourceId) {
    return http.put('/forwardSource/markActive', {sourceId})
}

// deleteEmails=0：仅停用并保留历史邮件；1：级联软删这些邮件。
export function forwardSourceDelete(sourceId, deleteEmails = 0) {
    return http.delete('/forwardSource/delete', {params: {sourceId, deleteEmails}})
}
