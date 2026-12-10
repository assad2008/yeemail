import http from '@/axios/index.js';

// state 由后端签发（短期 JWT），前端在发起授权前取一次并存进 sessionStorage，
// 回调时比对后再随 code 一起提交给后端二次校验签名。
export function oauthState() {
    return http.get('/oauth/state', { noMsg: true })
}

export function oauthGithubLogin(code, redirectUri, state) {
    return http.post('/oauth/github/login', { code, redirectUri, state })
}

export function oauthGoogleLogin(code, redirectUri, state) {
    return http.post('/oauth/google/login', { code, redirectUri, state })
}

export function oauthBindUser(form) {
    return http.put('/oauth/bindUser', form)
}
