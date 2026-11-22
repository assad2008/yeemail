import http from '@/axios/index.js';

export function contactList(params) {
    return http.get('/contact/list', { params })
}

export function contactPage(params) {
    return http.get('/contact/page', { params })
}

export function contactAdd(data) {
    return http.post('/contact/add', data)
}

export function contactUpdate(data) {
    return http.put('/contact/update', data)
}

export function contactDelete(contactIds) {
    return http.delete('/contact/delete?contactIds=' + contactIds)
}

export function contactRecord(list) {
    return http.post('/contact/record', { list }, { noMsg: true })
}

export function contactImport(list) {
    return http.post('/contact/import', { list }, { noMsg: true })
}
