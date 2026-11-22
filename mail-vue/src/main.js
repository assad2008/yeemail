import {createApp} from 'vue';
import App from './App.vue';
import router from './router';
import './style.css';
import { init } from '@/init/init.js';
import { createPinia } from 'pinia';
import piniaPluginPersistedstate from 'pinia-plugin-persistedstate';
import 'element-plus/theme-chalk/dark/css-vars.css';
import 'nprogress/nprogress.css';
import perm from "@/perm/perm.js";
const pinia = createPinia().use(piniaPluginPersistedstate)
import i18n from "@/i18n/index.js";
const app = createApp(App).use(pinia)

// 初始化失败（接口 5xx/断网）不能让整站停在启动遮罩里，渲染一个可重试的兜底页。
let booted = false

try {
    await init()
    booted = true
} catch (e) {
    console.error(e)
    renderBootError(e)
}

if (booted) {
    app.use(router).use(i18n).directive('perm',perm)
    app.mount('#app');
}

function renderBootError(error) {
    const loading = document.getElementById('loading-first')
    if (loading) {
        loading.remove()
    }

    const root = document.getElementById('app')
    if (!root) {
        return
    }

    root.innerHTML = ''

    const box = document.createElement('div')
    box.setAttribute('style', 'min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:24px;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;text-align:center;color:#303133')

    const title = document.createElement('h1')
    title.textContent = '加载失败 / Failed to load'
    title.setAttribute('style', 'font-size:18px;margin:0')

    const desc = document.createElement('p')
    desc.textContent = error?.message || '请检查网络后重试 / Check your network and try again'
    desc.setAttribute('style', 'margin:0;font-size:13px;line-height:1.6;color:#909399;max-width:520px;word-break:break-word')

    const btn = document.createElement('button')
    btn.type = 'button'
    btn.textContent = '重试 / Retry'
    btn.setAttribute('style', 'padding:9px 22px;border:0;border-radius:6px;background:#409eff;color:#fff;font-size:14px;cursor:pointer')
    btn.addEventListener('click', () => window.location.reload())

    box.appendChild(title)
    box.appendChild(desc)
    box.appendChild(btn)
    root.appendChild(box)
}
