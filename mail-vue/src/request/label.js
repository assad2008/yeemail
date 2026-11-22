import http from '@/axios/index.js';

export function labelList() {
    return http.get('/label/list', {noMsg: true})
}

export function labelSave(form) {
    return http.post('/label/save', form)
}

export function labelDelete(labelId) {
    return http.delete('/label/delete', {params: {labelId}})
}

// action: add / remove；payload 支持 emailIds 或 threadKeys
export function labelAssign(payload) {
    return http.post('/label/assign', payload)
}

export function labelSetFolder(payload) {
    return http.post('/label/folder', payload)
}
