import http from '@/axios/index.js';

export function ruleList(params) {
    return http.get('/rule/list', { params })
}

export function ruleSave(data) {
    return http.post('/rule/save', data, { noMsg: true })
}

export function ruleDelete(ruleIds) {
    return http.delete('/rule/delete?ruleIds=' + ruleIds)
}
