import http from '@/axios/index.js';

export function settingSet(setting) {
    return http.put('/setting/set', setting)
}

export function settingQuery() {
    return http.get('/setting/query')
}

export function websiteConfig() {
    return http.get('/setting/websiteConfig')
}

export function setBackground(background) {
    return http.put('/setting/setBackground',{background})
}

export function deleteBackground() {
    return http.delete('/setting/deleteBackground')
}

export function setLogo(logo) {
    return http.put('/setting/setLogo', {logo})
}

export function deleteLogo() {
    return http.delete('/setting/deleteLogo')
}

export function setBlackList(params) {
    return http.put('/setting/setBlacklist', params)
}