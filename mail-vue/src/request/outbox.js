import http from '@/axios/index.js';

export function outboxList(params) {
    return http.get('/outbox/list', { params })
}

export function outboxSchedule(data) {
    return http.post('/outbox/schedule', data, { noMsg: true })
}

export function outboxDelete(outboxIds) {
    return http.delete('/outbox/delete?outboxIds=' + outboxIds)
}

export function outboxRetry(outboxId) {
    return http.post('/outbox/retry', { outboxId }, { noMsg: true })
}
