import http from '@/axios/index.js';

export function loginUserInfo() {
    return http.get('/my/loginUserInfo')
}

export function resetPassword(password) {
    return http.put('/my/resetPassword', {password})
}

export function userDelete() {
    return http.delete('/my/delete')
}

export function setMySignature(signature) {
    return http.put('/my/setSignature', {signature})
}

export function setDefaultInbox(accountId) {
    return http.put('/my/defaultInbox', {accountId})
}

