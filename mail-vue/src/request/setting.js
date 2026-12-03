import http from '@/axios/index.js';

export function settingSet(setting) {
    return http.put('/setting/set', setting)
}

export function settingQuery() {
    return http.get('/setting/query')
}

export function otpSmsSettings() {
    return http.get('/setting/otpSms')
}

export function otpDiagnostics(q = '') {
    return http.get('/setting/otpSms/diagnostics', { params: { q } })
}

export function previewOtp(emailId, ai = false) {
    return http.post('/setting/otpSms/preview', { emailId, ai })
}

export function otpSmsHistory(page) {
    return http.get('/setting/otpSms/history', { params: { page } })
}

export function otpSmsHistoryContent(id) {
    return http.get(`/setting/otpSms/history/${id}/content`)
}

export function saveOtpSmsSettings(data) {
    return http.put('/setting/otpSms', data)
}

export function sendOtpSmsTest() {
    return http.post('/setting/otpSms/test')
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
