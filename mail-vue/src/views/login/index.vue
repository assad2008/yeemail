<template>
  <div id="login-box" :class="{ 'ym-dark': uiStore.dark }">
    <div v-if="settingStore.settings.background" class="custom-bg" :style="background"></div>
    <div v-else class="default-bg" aria-hidden="true">
      <span class="glow glow-1"></span>
      <span class="glow glow-2"></span>
      <span class="glow glow-3"></span>
      <span class="bg-grid"></span>
    </div>

    <div class="oauth-loading" :class="oauthLoading ? 'loading-show' : 'loading-hide'">
      <loading/>
    </div>

    <main class="auth-shell">
      <section class="brand-pane">
        <svg class="brand-watermark" viewBox="0 0 200 200" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true">
          <rect x="18" y="52" width="164" height="112" rx="26"/>
          <path d="M26 68l63 47a20 20 0 0 0 22 0l63-47"/>
        </svg>

        <div class="brand-lockup">
          <span class="brand-mark">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
              <rect x="2.5" y="4.5" width="19" height="15" rx="3.5"/>
              <path d="m3.5 7.2 7.1 5.3a2.4 2.4 0 0 0 2.8 0L20.5 7.2"/>
            </svg>
          </span>
          <span class="brand-name">Yee Mail</span>
        </div>

        <div class="brand-copy">
          <h1>你的域名<br/>你的邮箱</h1>
          <p>基于 Cloudflare Workers 的轻量邮箱服务，多域名收发、实时推送、附件云存储，一个控制台全部搞定。</p>
        </div>

        <ul class="brand-points">
          <li>
            <span class="point-icon">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round">
                <circle cx="12" cy="12" r="9"/>
                <path d="M3.2 9h17.6M3.2 15h17.6M12 3a15 15 0 0 1 0 18 15 15 0 0 1 0-18Z"/>
              </svg>
            </span>
            <div><b>多域名邮箱</b><small>一个账号管理全部域名</small></div>
          </li>
          <li>
            <span class="point-icon">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
                <path d="M13 2 4.5 13.5H11l-1 8.5 8.5-11.5H12l1-8.5Z"/>
              </svg>
            </span>
            <div><b>邮件实时到达</b><small>连接保持，新邮件即时提醒</small></div>
          </li>
          <li>
            <span class="point-icon">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
                <path d="M12 3 4.5 6v6c0 4.4 3.1 7.7 7.5 9 4.4-1.3 7.5-4.6 7.5-9V6L12 3Z"/>
                <path d="m9 12 2.2 2.2L15.5 10"/>
              </svg>
            </span>
            <div><b>Serverless 部署</b><small>Cloudflare 全球网络加速</small></div>
          </li>
        </ul>

        <div class="brand-footer">
          <span class="status-dot"></span>
          Powered by Cloudflare Workers
        </div>
      </section>

      <section class="form-pane" :style="customBgStyle">
        <div class="mobile-brand">
          <span class="brand-mark">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
              <rect x="2.5" y="4.5" width="19" height="15" rx="3.5"/>
              <path d="m3.5 7.2 7.1 5.3a2.4 2.4 0 0 0 2.8 0L20.5 7.2"/>
            </svg>
          </span>
          <span>Yee Mail</span>
        </div>

        <header class="form-head">
          <h2>{{ show === 'login' ? $t('loginHeading') : $t('regHeading') }}</h2>
          <p>{{ show === 'login' ? $t('loginTitle') : $t('regTitle') }}</p>
        </header>

        <nav class="auth-tabs" v-if="settingStore.settings.register === 0">
          <button type="button" class="auth-tab" :class="{ active: show === 'login' }" @click="show = 'login'">{{ $t('loginBtn') }}</button>
          <button type="button" class="auth-tab" :class="{ active: show === 'register' }" @click="show = 'register'">{{ $t('regBtn') }}</button>
        </nav>

        <div class="form-body" v-show="show === 'login'">
          <el-input v-model="form.email" :class="!hideLoginDomain ? 'email-input' : ''" type="text"
                    :placeholder="$t('emailAccount')" autocomplete="off" @keyup.enter="submit">
            <template #prefix>
              <Icon class="field-icon" icon="mingcute:mail-line" width="18" height="18"/>
            </template>
            <template #append v-if="!hideLoginDomain">
              <div class="domain-picker" @click.stop="openSelect">
                <el-select
                    v-if="show === 'login'"
                    ref="mySelect"
                    v-model="suffix"
                    :placeholder="$t('select')"
                    class="select"
                >
                  <el-option
                      v-for="item in domainList"
                      :key="item"
                      :label="item"
                      :value="item"
                  />
                </el-select>
                <span class="domain-text">{{ suffix }}</span>
                <Icon class="domain-arrow" icon="mingcute:down-small-fill" width="18" height="18"/>
              </div>
            </template>
          </el-input>

          <el-input v-model="form.password" :placeholder="$t('password')" type="password" autocomplete="off"
                    show-password @keyup.enter="submit">
            <template #prefix>
              <Icon class="field-icon" icon="mingcute:lock-line" width="18" height="18"/>
            </template>
          </el-input>

          <div class="turnstile-block" v-if="verifyShow">
            <div ref="loginTurnstileContainer" :key="turnstileContainerKey"></div>
            <span class="turnstile-error" v-if="botJsError">{{ $t('verifyModuleFailed', {action: $t('loginBtn')}) }}</span>
          </div>

          <button type="button" class="btn-primary" :disabled="loginLoading" @click="submit">
            <span class="spinner" v-if="loginLoading"></span>
            <span>{{ $t('loginBtn') }}</span>
          </button>
        </div>

        <div class="form-body" v-show="show !== 'login'">
          <el-input v-model="registerForm.email" :class="!hideLoginDomain ? 'email-input' : ''" type="text"
                    :placeholder="$t('emailAccount')" autocomplete="off" @keyup.enter="submitRegister">
            <template #prefix>
              <Icon class="field-icon" icon="mingcute:mail-line" width="18" height="18"/>
            </template>
            <template #append v-if="!hideLoginDomain">
              <div class="domain-picker" @click.stop="openSelect">
                <el-select
                    v-if="show !== 'login'"
                    ref="mySelect"
                    v-model="suffix"
                    :placeholder="$t('select')"
                    class="select"
                >
                  <el-option
                      v-for="item in domainList"
                      :key="item"
                      :label="item"
                      :value="item"
                  />
                </el-select>
                <span class="domain-text">{{ suffix }}</span>
                <Icon class="domain-arrow" icon="mingcute:down-small-fill" width="18" height="18"/>
              </div>
            </template>
          </el-input>

          <el-input v-model="registerForm.password" :placeholder="$t('password')" type="password" autocomplete="off"
                    show-password @keyup.enter="submitRegister">
            <template #prefix>
              <Icon class="field-icon" icon="mingcute:lock-line" width="18" height="18"/>
            </template>
          </el-input>

          <el-input v-model="registerForm.confirmPassword" :placeholder="$t('confirmPwd')" type="password"
                    autocomplete="off" show-password @keyup.enter="submitRegister">
            <template #prefix>
              <Icon class="field-icon" icon="mingcute:check-circle-line" width="18" height="18"/>
            </template>
          </el-input>

          <el-input v-if="settingStore.settings.regKey === 0" v-model="registerForm.code" :placeholder="$t('regKey')"
                    type="text" autocomplete="off" @keyup.enter="submitRegister">
            <template #prefix>
              <Icon class="field-icon" icon="mingcute:key-2-line" width="18" height="18"/>
            </template>
          </el-input>

          <el-input v-if="settingStore.settings.regKey === 2" v-model="registerForm.code"
                    :placeholder="$t('regKeyOptional')" type="text" autocomplete="off" @keyup.enter="submitRegister">
            <template #prefix>
              <Icon class="field-icon" icon="mingcute:key-2-line" width="18" height="18"/>
            </template>
          </el-input>

          <div class="turnstile-block" v-if="verifyShow">
            <div ref="registerTurnstileContainer" :key="turnstileContainerKey"></div>
            <span class="turnstile-error" v-if="botJsError">{{ $t('verifyModuleFailed', {action: $t('regBtn')}) }}</span>
          </div>

          <button type="button" class="btn-primary" :disabled="registerLoading" @click="submitRegister">
            <span class="spinner" v-if="registerLoading"></span>
            <span>{{ $t('regBtn') }}</span>
          </button>
        </div>

        <div class="oauth-area" v-if="oauthProviders.length > 0">
          <div class="divider"></div>
          <div class="oauth-row">
            <button v-for="p in oauthProviders" :key="p.key" type="button" class="btn-oauth" @click="oauthLogin(p.key)">
              <el-avatar v-if="p.iconType === 'image'" :src="p.icon" :size="18"/>
              <Icon v-else :icon="p.icon" width="18" height="18"/>
              <span>{{ p.label }}</span>
            </button>
          </div>
        </div>

        <div class="legal">Yee Mail · 你的私有邮箱服务</div>
      </section>
    </main>

    <el-dialog class="bind-dialog" v-model="showBindForm" title="注册邮箱">
      <div class="bind-container">
        <el-input v-model="bindForm.email" :class="!hideLoginDomain ? 'email-input' : ''" type="text"
                  :placeholder="$t('emailAccount')" autocomplete="off" @keyup.enter="bind">
          <template #prefix>
            <Icon class="field-icon" icon="mingcute:mail-line" width="18" height="18"/>
          </template>
          <template #append v-if="!hideLoginDomain">
            <div class="domain-picker" @click.stop="openSelect">
              <el-select
                  ref="mySelect"
                  v-model="suffix"
                  :placeholder="$t('select')"
                  class="select"
              >
                <el-option
                    v-for="item in domainList"
                    :key="item"
                    :label="item"
                    :value="item"
                />
              </el-select>
              <span class="domain-text">{{ suffix }}</span>
              <Icon class="domain-arrow" icon="mingcute:down-small-fill" width="18" height="18"/>
            </div>
          </template>
        </el-input>

        <el-input v-if="settingStore.settings.regKey === 0" v-model="bindForm.code" :placeholder="$t('regKey')"
                  type="text" autocomplete="off" @keyup.enter="bind">
          <template #prefix>
            <Icon class="field-icon" icon="mingcute:key-2-line" width="18" height="18"/>
          </template>
        </el-input>

        <el-input v-if="settingStore.settings.regKey === 2" v-model="bindForm.code"
                  :placeholder="$t('regKeyOptional')" type="text" autocomplete="off" @keyup.enter="bind">
          <template #prefix>
            <Icon class="field-icon" icon="mingcute:key-2-line" width="18" height="18"/>
          </template>
        </el-input>

        <button type="button" class="btn-primary" :disabled="bindLoading" @click="bind">
          <span class="spinner" v-if="bindLoading"></span>
          <span>绑定</span>
        </button>
      </div>
    </el-dialog>
  </div>
</template>

<script setup>
import router from "@/router";
import {useRoute} from "vue-router";
import {computed, nextTick, onBeforeUnmount, reactive, ref, watch} from "vue";
import {login} from "@/request/login.js";
import {register} from "@/request/login.js";
import {websiteConfig} from "@/request/setting.js";
import {isEmail} from "@/utils/verify-utils.js";
import {useSettingStore} from "@/store/setting.js";
import {useAccountStore} from "@/store/account.js";
import {useUserStore} from "@/store/user.js";
import {useUiStore} from "@/store/ui.js";
import {Icon} from "@iconify/vue";
import {cvtR2Url} from "@/utils/convert.js";
import {loginUserInfo} from "@/request/my.js";
import {permsToRouter} from "@/perm/perm.js";
import {useI18n} from "vue-i18n";
import {oauthBindUser, oauthGithubLogin, oauthGoogleLogin, oauthState} from "@/request/ouath.js";
import {reloadTurnstileScript} from "@/utils/turnstile-script.js";
import loading from "@/components/loading/index.vue";

const {t} = useI18n();
const accountStore = useAccountStore();
const userStore = useUserStore();
const uiStore = useUiStore();
const settingStore = useSettingStore();
const route = useRoute();
const loginLoading = ref(false)
const bindLoading = ref(false)
const oauthLoading = ref(false);
const showBindForm = ref(false);
const show = ref('login')

const oauthKeys = ['github', 'google']

// 只认本地 sessionStorage：回调里的 state 现在是后端签发的凭证，不再用来标识 provider
//（旧实现把 state 当 provider 用，等于完全没有 CSRF 防护）。
function currentOauthProvider() {
  const fromStore = sessionStorage.getItem('oauthProvider')
  return oauthKeys.includes(fromStore) ? fromStore : null
}

const oauthProviders = computed(() => {
  const allProviders = [
    { key: 'google', label: 'Google', icon: 'devicon:google', iconType: 'iconify' },
    { key: 'github', label: 'GitHub', icon: 'codicon:github-inverted', iconType: 'iconify' },
  ]
  return allProviders.filter(p => settingStore.settings[p.key + 'Switch'] === 0)
})

const bindForm = reactive({
  email: '',
  bindToken: '',
  code: ''
})

const form = reactive({
  email: '',
  password: '',

});
const mySelect = ref()
const suffix = ref('')
const registerForm = reactive({
  email: '',
  password: '',
  confirmPassword: '',
  code: null
})
const domainList = settingStore.domainList;
const registerLoading = ref(false)
suffix.value = domainList[0]
const verifyShow = ref(false)
let verifyToken = ''
let turnstileId = null
const botJsError = ref(false)
let turnstileLoading = false
const loginTurnstileContainer = ref(null)
const registerTurnstileContainer = ref(null)
const turnstileContainer = computed(() => show.value === 'login' ? loginTurnstileContainer.value : registerTurnstileContainer.value)
const turnstileContainerKey = ref(0)

function clearTurnstile() {
  if (turnstileId !== null) window.turnstile?.remove(turnstileId)
  turnstileId = null
  verifyShow.value = false
  botJsError.value = false
  verifyToken = ''
}

watch(show, clearTurnstile)
onBeforeUnmount(clearTurnstile)

function renderTurnstile(api, container) {
  turnstileId = api.render(container, {
    sitekey: settingStore.settings.siteKey,
    size: 'flexible',
    callback: (token) => {
      if (turnstileContainer.value !== container) return
      verifyToken = token
      botJsError.value = false
    },
    'expired-callback': () => {
      if (turnstileContainer.value === container) verifyToken = ''
    },
    'error-callback': () => {
      if (turnstileContainer.value !== container) return true
      verifyToken = ''
      botJsError.value = true
      return true
    }
  })
}

async function showTurnstile() {
  if (turnstileLoading) return
  verifyToken = ''
  botJsError.value = false
  verifyShow.value = true
  turnstileLoading = true
  await nextTick()
  let container = turnstileContainer.value
  try {
    if (!container) return
    if (turnstileId !== null) {
      window.turnstile.reset(turnstileId)
    } else {
      renderTurnstile(window.turnstile, container)
    }
  } catch (error) {
    if (turnstileContainer.value !== container) return
    turnstileId = null
    turnstileContainerKey.value++
    await nextTick()
    container = turnstileContainer.value
    try {
      if (!container) return
      const api = await reloadTurnstileScript()
      if (turnstileContainer.value === container) renderTurnstile(api, container)
    } catch (error) {
      if (turnstileContainer.value === container) botJsError.value = true
      console.warn('Turnstile recovery failed', error)
    }
  } finally {
    turnstileLoading = false
  }
}

function needsTurnstile(mode, open) {
  if (verifyToken || (mode !== 0 && !(mode === 2 && open))) return false
  if (!verifyShow.value || botJsError.value) showTurnstile()
  else if (!turnstileLoading) ElMessage({message: t('botVerifyMsg'), type: 'error', plain: true})
  return true
}

const loginOpacity = computed(() => {
  const opacity = settingStore.settings.loginOpacity
  return uiStore.dark ? `rgba(0, 0, 0, ${opacity})` : `rgba(255, 255, 255, ${opacity})`
})

const hideLoginDomain = computed(() => settingStore.settings.loginDomain === 1)

const background = computed(() => {

  return settingStore.settings.background ? {
    'background-image': `url(${cvtR2Url(settingStore.settings.background)})`,
    'background-repeat': 'no-repeat',
    'background-size': 'cover',
    'background-position': 'center'
  } : ''
})

const customBgStyle = computed(() => settingStore.settings.background ? {
  background: loginOpacity.value,
  'backdrop-filter': 'blur(20px)',
  '-webkit-backdrop-filter': 'blur(20px)'
} : {})

const openSelect = () => {
  mySelect.value.toggleMenu()
}

const getFullEmail = (email) => {
  return hideLoginDomain.value ? email : email + suffix.value
}

const getEmailName = (email) => {
  return email.split('@')[0]
}

async function oauthLogin(provider) {
  const clientId = settingStore.settings[provider + 'ClientId']
  const redirectUri = encodeURIComponent(window.location.origin + '/login')

  // 先向后端要一个短期 state，授权回调时校验，防止把别人的 code 塞进当前浏览器。
  let state = ''
  try {
    const data = await oauthState()
    state = data?.state || ''
  } catch (e) {
    state = ''
  }

  if (!state) {
    ElMessage({
      message: t('reqFailErrorMsg'),
      type: 'error',
      plain: true,
    })
    return
  }

  sessionStorage.setItem('oauthProvider', provider)
  sessionStorage.setItem('oauthState', state)

  const encodedState = encodeURIComponent(state)
  const authorizeUrls = {
    github: `https://github.com/login/oauth/authorize?client_id=${clientId}&redirect_uri=${redirectUri}&scope=user:email&state=${encodedState}`,
    google: `https://accounts.google.com/o/oauth2/v2/auth?client_id=${clientId}&redirect_uri=${redirectUri}&response_type=code&scope=openid+profile+email&state=${encodedState}`,
  }
  window.location.href = authorizeUrls[provider]
}

const loginFns = {
  github: oauthGithubLogin,
  google: oauthGoogleLogin,
}

oauthGetUser();

async function oauthGetUser() {

  const params = new URLSearchParams(window.location.search)
  const code = params.get('code')
  if (!code) return

  const provider = currentOauthProvider()
  const callbackState = params.get('state')
  const expectedState = sessionStorage.getItem('oauthState')

  // state 不匹配说明这次回调不是本浏览器发起的（登录 CSRF），直接丢弃，不做 code 交换。
  if (!provider || !callbackState || !expectedState || callbackState !== expectedState) {
    sessionStorage.removeItem('oauthProvider')
    sessionStorage.removeItem('oauthState')
    window.history.replaceState({}, '', window.location.origin + window.location.pathname)
    ElMessage({
      message: t('oauthStateInvalid'),
      type: 'error',
      duration: 4000,
      plain: true,
    })
    return
  }

  oauthLoading.value = true
  sessionStorage.removeItem('oauthProvider')
  sessionStorage.removeItem('oauthState')
  window.history.replaceState({}, '', window.location.origin + window.location.pathname)

  loginFns[provider](code, window.location.origin + '/login', callbackState).then(data => {

    bindForm.bindToken = data.bindToken;

    if (!data.token) {
      showBindForm.value = true
      oauthLoading.value = false
      ElMessage({
        message: '请注册绑定一个邮箱',
        type: 'warning',
        duration: 4000,
        plain: true,
      })
      return;
    }

    saveToken(data.token);
  }).catch(() => {
    oauthLoading.value = false
  })
}

function bind() {

  if (bindLoading.value) return

  if (!bindForm.email) {
    ElMessage({
      message: t('emptyEmailMsg'),
      type: 'error',
      plain: true,
    })
    return
  }


  if (getEmailName(bindForm.email).length < settingStore.settings.minEmailPrefix) {
    ElMessage({
      message: t('minEmailPrefix', {msg: settingStore.settings.minEmailPrefix}),
      type: 'error',
      plain: true,
    })
    return
  }

  let email = getFullEmail(bindForm.email);


  if (!isEmail(email)) {
    ElMessage({
      message: t('notEmailMsg'),
      type: 'error',
      plain: true,
    })
    return
  }

  if (settingStore.settings.regKey === 0) {

    if (!bindForm.code) {

      ElMessage({
        message: t('emptyRegKeyMsg'),
        type: 'error',
        plain: true,
      })
      return
    }

  }

  const form = {email, bindToken: bindForm.bindToken, code: bindForm.code}

  bindLoading.value = true
  oauthBindUser(form).then(data => {
    saveToken(data.token)
  }).catch(() => {
    bindLoading.value = false
  })
}

const submit = () => {

  if (loginLoading.value) return

  if (!form.email) {
    ElMessage({
      message: t('emptyEmailMsg'),
      type: 'error',
      plain: true,
    })
    return
  }

  let email = getFullEmail(form.email);

  if (!isEmail(email)) {
    ElMessage({
      message: t('notEmailMsg'),
      type: 'error',
      plain: true,
    })
    return
  }

  if (!form.password) {
    ElMessage({
      message: t('emptyPwdMsg'),
      type: 'error',
      plain: true,
    })
    return
  }

  const {loginVerify, loginVerifyOpen} = settingStore.settings
  if (needsTurnstile(loginVerify, loginVerifyOpen)) return

  const token = verifyToken
  loginLoading.value = true
  login(email, form.password, token).then(data => saveToken(data.token)).catch(res => {
    if (res.code === 400) settingStore.settings.loginVerifyOpen = true
    if (show.value === 'login' && (token || res.code === 400)) showTurnstile()
  }).finally(() => {
    loginLoading.value = false
  })
}

async function saveToken(token) {
  localStorage.setItem('token', token)
  refreshWebsiteConfig()
  const user = await loginUserInfo();
  accountStore.openInitialMailbox(user);
  userStore.user = user;
  const routers = permsToRouter(user.permKeys);
  routers.forEach(routerData => {
    router.addRoute('layout', routerData);
  });
  await router.replace({name: 'layout'})
  uiStore.showNotice()
  oauthLoading.value = false;
  bindLoading.value = false;
}

function refreshWebsiteConfig() {
  websiteConfig().then(setting => {
    settingStore.settings = setting
    settingStore.domainList = setting.domainList
    if (!suffix.value && setting.domainList.length > 0) {
      suffix.value = setting.domainList[0]
    }
    document.title = setting.title
  }).catch(e => {
    console.error(e)
  })
}


function submitRegister() {

  if (registerLoading.value) return

  if (!registerForm.email) {
    ElMessage({
      message: t('emptyEmailMsg'),
      type: 'error',
      plain: true,
    })
    return
  }

  if (getEmailName(registerForm.email).length < settingStore.settings.minEmailPrefix) {
    ElMessage({
      message: t('minEmailPrefix', {msg: settingStore.settings.minEmailPrefix}),
      type: 'error',
      plain: true,
    })
    return
  }

  const email = getFullEmail(registerForm.email);

  if (!isEmail(email)) {
    ElMessage({
      message: t('notEmailMsg'),
      type: 'error',
      plain: true,
    })
    return
  }

  if (!registerForm.password) {
    ElMessage({
      message: t('emptyPwdMsg'),
      type: 'error',
      plain: true,
    })
    return
  }

  if (registerForm.password.length < 6) {
    ElMessage({
      message: t('pwdLengthMsg'),
      type: 'error',
      plain: true,
    })
    return
  }

  if (registerForm.password !== registerForm.confirmPassword) {

    ElMessage({
      message: t('confirmPwdFailMsg'),
      type: 'error',
      plain: true,
    })
    return
  }

  if (settingStore.settings.regKey === 0) {

    if (!registerForm.code) {

      ElMessage({
        message: t('emptyRegKeyMsg'),
        type: 'error',
        plain: true,
      })
      return
    }

  }

  const {registerVerify, regVerifyOpen} = settingStore.settings
  if (needsTurnstile(registerVerify, regVerifyOpen)) return

  registerLoading.value = true

  const form = {
    email,
    password: registerForm.password,
    token: verifyToken,
    code: registerForm.code
  }

  register(form).then(({regVerifyOpen}) => {
    show.value = 'login'
    registerForm.email = ''
    registerForm.password = ''
    registerForm.confirmPassword = ''
    registerForm.code = ''
    registerLoading.value = false
    settingStore.settings.regVerifyOpen = regVerifyOpen
    ElMessage({
      message: t('regSuccessMsg'),
      type: 'success',
      plain: true,
    })
  }).catch(res => {

    registerLoading.value = false

    if (res.code === 400) settingStore.settings.regVerifyOpen = true
    if (show.value === 'register' && (form.token || res.code === 400)) showTurnstile()
  });
}

</script>


<style>
.el-select-dropdown__item {
  padding: 0 15px;
}

.no-autofill-pwd {
  .el-input__inner {
    -webkit-text-security: disc !important;
  }
}
</style>

<style lang="scss" scoped>

#login-box {
  --ym-primary: #6366f1;
  --ym-primary-2: #8b5cf6;
  --ym-accent: #0ea5e9;
  --ym-card-bg: #ffffff;
  --ym-field-bg: #f4f5fa;
  --ym-field-bg-focus: #ffffff;
  --ym-field-border: #e7e9f2;
  --ym-line: #e8eaf1;
  --ym-tab-active-bg: #ffffff;
  --ym-text: #101828;
  --ym-text-soft: #667085;
  --ym-ring: rgba(99, 102, 241, 0.16);

  position: relative;
  width: 100%;
  min-height: 100%;
  padding: 32px;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden auto;
  background: #f2f4fb;
  color: var(--ym-text);
}

#login-box.ym-dark {
  --ym-card-bg: #14161d;
  --ym-field-bg: #1c1f28;
  --ym-field-bg-focus: #232733;
  --ym-field-border: #2b2f3b;
  --ym-line: #262a35;
  --ym-text: #f2f4f8;
  --ym-text-soft: #9aa2b1;
  --ym-ring: rgba(129, 140, 248, 0.22);
  --ym-primary: #a5b4fc;
  --ym-tab-active-bg: #262a35;

  background: #0a0c12;
}

.default-bg {
  position: absolute;
  inset: 0;
  overflow: hidden;
  z-index: 0;
  background:
      radial-gradient(900px 620px at 6% 4%, rgba(99, 102, 241, 0.22), transparent 62%),
      radial-gradient(760px 540px at 94% 8%, rgba(14, 165, 233, 0.18), transparent 60%),
      radial-gradient(820px 700px at 48% 108%, rgba(139, 92, 246, 0.18), transparent 62%),
      linear-gradient(160deg, #f8f9ff 0%, #eef1fb 55%, #f7f8fd 100%);

  .glow {
    position: absolute;
    border-radius: 50%;
    filter: blur(80px);
    opacity: 0.55;
  }

  .glow-1 {
    width: 360px;
    height: 360px;
    background: #a5b4fc;
    top: -90px;
    left: -70px;
  }

  .glow-2 {
    width: 300px;
    height: 300px;
    background: #7dd3fc;
    right: -50px;
    top: 26%;
  }

  .glow-3 {
    width: 420px;
    height: 420px;
    background: #c4b5fd;
    bottom: -180px;
    left: 28%;
  }

  .bg-grid {
    position: absolute;
    inset: 0;
    background-image:
        linear-gradient(rgba(99, 102, 241, 0.055) 1px, transparent 1px),
        linear-gradient(90deg, rgba(99, 102, 241, 0.055) 1px, transparent 1px);
    background-size: 56px 56px;
    mask-image: radial-gradient(circle at 50% 42%, #000 0%, transparent 72%);
    -webkit-mask-image: radial-gradient(circle at 50% 42%, #000 0%, transparent 72%);
  }
}

#login-box.ym-dark .default-bg {
  background:
      radial-gradient(900px 620px at 6% 4%, rgba(79, 70, 229, 0.35), transparent 62%),
      radial-gradient(760px 540px at 94% 8%, rgba(14, 165, 233, 0.22), transparent 60%),
      radial-gradient(820px 700px at 48% 108%, rgba(139, 92, 246, 0.24), transparent 62%),
      linear-gradient(160deg, #0b0e15 0%, #090b10 60%, #0c0f16 100%);

  .glow {
    opacity: 0.32;
  }
}

.custom-bg {
  position: absolute;
  inset: 0;
  z-index: 0;
}

.auth-shell {
  position: relative;
  z-index: 2;
  width: min(1100px, 100%);
  min-height: min(650px, calc(100vh - 64px));
  max-height: calc(100vh - 64px);
  display: flex;
  border-radius: 28px;
  overflow: hidden;
  background: var(--ym-card-bg);
  box-shadow:
      0 40px 90px -32px rgba(23, 31, 70, 0.38),
      0 2px 8px rgba(23, 31, 70, 0.06),
      0 0 0 1px rgba(255, 255, 255, 0.55);
}

#login-box.ym-dark .auth-shell {
  box-shadow:
      0 40px 90px -28px rgba(0, 0, 0, 0.75),
      0 0 0 1px rgba(255, 255, 255, 0.06);
}

/* ---------- left: brand ---------- */

.brand-pane {
  position: relative;
  flex: 1 1 54%;
  min-width: 0;
  padding: 52px 48px 44px;
  display: flex;
  flex-direction: column;
  gap: 34px;
  color: #fff;
  overflow: hidden;
  background: linear-gradient(155deg, #4f46e5 0%, #6d28d9 48%, #0ea5e9 130%);

  &::before {
    content: "";
    position: absolute;
    width: 540px;
    height: 540px;
    border-radius: 50%;
    top: -220px;
    right: -190px;
    background: radial-gradient(circle, rgba(255, 255, 255, 0.24), transparent 66%);
  }

  &::after {
    content: "";
    position: absolute;
    inset: 0;
    background-image: radial-gradient(rgba(255, 255, 255, 0.18) 1px, transparent 1px);
    background-size: 22px 22px;
    opacity: 0.28;
    mask-image: linear-gradient(180deg, #000 0%, transparent 74%);
    -webkit-mask-image: linear-gradient(180deg, #000 0%, transparent 74%);
  }
}

.brand-watermark {
  position: absolute;
  right: -30px;
  bottom: -40px;
  width: 300px;
  height: 300px;
  color: rgba(255, 255, 255, 0.14);
  z-index: 0;
  transform: rotate(-8deg);
}

.brand-lockup,
.brand-copy,
.brand-points,
.brand-footer {
  position: relative;
  z-index: 1;
}

.brand-lockup {
  display: flex;
  align-items: center;
  gap: 12px;
}

.brand-mark {
  width: 42px;
  height: 42px;
  border-radius: 13px;
  display: grid;
  place-items: center;
  color: #fff;
  background: rgba(255, 255, 255, 0.16);
  border: 1px solid rgba(255, 255, 255, 0.34);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.35);
  backdrop-filter: blur(6px);
  flex: none;

  svg {
    width: 23px;
    height: 23px;
  }
}

.brand-name {
  font-size: 20px;
  font-weight: 700;
  letter-spacing: 0.2px;
}

.brand-copy {
  h1 {
    font-size: 36px;
    line-height: 1.22;
    font-weight: 800;
    letter-spacing: -0.6px;
  }

  p {
    margin-top: 14px;
    max-width: 34em;
    font-size: 14px;
    line-height: 1.8;
    color: rgba(255, 255, 255, 0.78);
  }
}

.brand-points {
  display: flex;
  flex-direction: column;
  gap: 16px;
  margin-top: auto;

  li {
    display: flex;
    align-items: flex-start;
    gap: 12px;
  }

  b {
    display: block;
    font-size: 14px;
    font-weight: 600;
  }

  small {
    display: block;
    margin-top: 2px;
    font-size: 12.5px;
    color: rgba(255, 255, 255, 0.7);
  }
}

.point-icon {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  display: grid;
  place-items: center;
  flex: none;
  color: #fff;
  background: rgba(255, 255, 255, 0.14);
  border: 1px solid rgba(255, 255, 255, 0.2);

  svg {
    width: 18px;
    height: 18px;
  }
}

.brand-footer {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: rgba(255, 255, 255, 0.62);
}

.status-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #4ade80;
  box-shadow: 0 0 0 4px rgba(74, 222, 128, 0.18);
}

/* ---------- right: form ---------- */

.form-pane {
  position: relative;
  flex: 0 0 46%;
  min-width: 400px;
  padding: 46px 44px;
  display: flex;
  flex-direction: column;
  justify-content: center;
  background: var(--ym-card-bg);
  overflow-y: auto;
}

.mobile-brand {
  display: none;
  align-items: center;
  gap: 10px;
  margin-bottom: 22px;
  font-size: 17px;
  font-weight: 700;
  color: var(--ym-text);

  .brand-mark {
    width: 34px;
    height: 34px;
    border-radius: 10px;
    color: #fff;
    background: linear-gradient(140deg, #6366f1, #8b5cf6 60%, #0ea5e9 130%);
    border: none;
    box-shadow: 0 6px 16px -6px rgba(99, 102, 241, 0.9);
  }
}

.form-head {
  margin-bottom: 22px;

  h2 {
    font-size: 26px;
    font-weight: 700;
    letter-spacing: -0.3px;
    color: var(--ym-text);
  }

  p {
    margin-top: 8px;
    font-size: 13.5px;
    line-height: 1.6;
    color: var(--ym-text-soft);
  }
}

.auth-tabs {
  display: flex;
  gap: 4px;
  padding: 4px;
  margin-bottom: 22px;
  border-radius: 12px;
  background: var(--ym-field-bg);
}

.auth-tab {
  flex: 1;
  padding: 9px 0;
  border-radius: 9px;
  font-size: 14px;
  font-weight: 600;
  color: var(--ym-text-soft);
  cursor: pointer;
  transition: background 0.2s, color 0.2s, box-shadow 0.2s;

  &.active {
    color: var(--ym-primary);
    background: var(--ym-tab-active-bg);
    box-shadow: 0 2px 8px rgba(16, 24, 40, 0.08);
  }

  &:not(.active):hover {
    color: var(--ym-text);
  }
}

.form-body {
  display: flex;
  flex-direction: column;
  gap: 14px;

  :deep(.el-input__wrapper) {
    min-height: 46px;
    padding: 0 14px;
    border-radius: 12px;
    background: var(--ym-field-bg);
    box-shadow: inset 0 0 0 1px var(--ym-field-border);
    transition: background 0.2s, box-shadow 0.2s;
  }

  :deep(.el-input__wrapper:hover) {
    box-shadow: inset 0 0 0 1px #cfd3e2;
  }

  :deep(.el-input__wrapper.is-focus) {
    background: var(--ym-field-bg-focus);
    box-shadow: inset 0 0 0 1px var(--ym-primary), 0 0 0 3px var(--ym-ring);
  }

  :deep(.el-input__inner) {
    height: 44px;
    font-size: 14px;
    color: var(--ym-text);
  }

  :deep(.el-input__prefix) {
    margin-right: 6px;
  }

  :deep(.el-input__suffix) {
    color: var(--ym-text-soft);
  }

  :deep(.el-input-group__append) {
    padding: 0 !important;
    border: none;
    background: var(--ym-field-bg);
    box-shadow: inset 1px 0 0 var(--ym-field-border);
    border-radius: 0 12px 12px 0;
    overflow: hidden;
  }

  .email-input :deep(.el-input__wrapper) {
    border-radius: 12px 0 0 12px;
  }
}

.field-icon {
  color: var(--ym-text-soft);
}

.domain-picker {
  display: flex;
  align-items: center;
  gap: 2px;
  height: 100%;
  padding: 0 8px 0 12px;
  cursor: pointer;
  color: var(--ym-text);
  font-size: 13.5px;
  font-weight: 500;
  max-width: 168px;
}

.domain-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.domain-arrow {
  flex: none;
  color: var(--ym-text-soft);
}

.select {
  position: absolute;
  right: 24px;
  width: 120px;
  opacity: 0;
  pointer-events: none;
  visibility: hidden;
}

.btn-primary {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  width: 100%;
  height: 46px;
  margin-top: 4px;
  border-radius: 12px;
  border: none;
  cursor: pointer;
  font-size: 15px;
  font-weight: 600;
  letter-spacing: 0.2px;
  color: #fff;
  background: linear-gradient(135deg, #6366f1 0%, #8b5cf6 58%, #0ea5e9 135%);
  box-shadow: 0 14px 26px -14px rgba(99, 102, 241, 0.95);
  transition: transform 0.18s, box-shadow 0.18s, filter 0.18s;

  &:hover:not(:disabled) {
    transform: translateY(-1px);
    box-shadow: 0 18px 30px -14px rgba(99, 102, 241, 1);
    filter: saturate(1.06);
  }

  &:active:not(:disabled) {
    transform: translateY(0);
  }

  &:disabled {
    cursor: default;
    opacity: 0.78;
  }
}

.spinner {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  border: 2px solid rgba(255, 255, 255, 0.45);
  border-top-color: #fff;
  animation: ym-spin 0.7s linear infinite;
}

@keyframes ym-spin {
  to {
    transform: rotate(360deg);
  }
}

.turnstile-block {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.turnstile-error {
  font-size: 12px;
  color: var(--el-color-danger);
}

.oauth-area {
  margin-top: 20px;
}

.divider {
  height: 1px;
  margin-bottom: 16px;
  background: var(--ym-line);
}

.oauth-row {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
  gap: 10px;
}

.btn-oauth {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  height: 44px;
  border-radius: 12px;
  border: 1px solid var(--ym-line);
  background: transparent;
  color: var(--ym-text);
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  transition: background 0.18s, border-color 0.18s, color 0.18s;

  &:hover {
    background: var(--ym-field-bg);
    border-color: var(--ym-primary);
    color: var(--ym-primary);
  }
}

.legal {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 18px;
  text-align: center;
  font-size: 12px;
  letter-spacing: 0.2px;
  color: var(--ym-text-soft);
  opacity: 0.8;
}

/* ---------- dialog ---------- */

.bind-container {
  display: flex;
  flex-direction: column;
  gap: 14px;

  :deep(.el-input__wrapper) {
    min-height: 44px;
    border-radius: 10px;
  }

  :deep(.el-input-group__append) {
    padding: 0 !important;
    border: none;
  }

  .btn-primary {
    margin-top: 4px;
  }
}

:global(.bind-dialog) {
  width: 400px !important;

  @media (max-width: 440px) {
    width: calc(100% - 40px) !important;
    margin-right: 20px !important;
    margin-left: 20px !important;
  }
}

.oauth-loading {
  position: fixed;
  display: flex;
  align-items: center;
  justify-content: center;
  background-color: var(--loadding-background);
  left: 0;
  z-index: 20;
  top: 0;
  width: 100%;
  height: 100%;
  backdrop-filter: blur(2px);
}

.loading-show {
  transition: all 200ms ease 200ms;
  opacity: 1;
}

.loading-hide {
  pointer-events: none;
  transition: var(--loading-hide-transition);
  opacity: 0;
}

@media (max-width: 1024px) {
  .auth-shell {
    width: 100%;
  }

  .brand-pane {
    padding: 44px 34px;
    gap: 26px;

    .brand-copy h1 {
      font-size: 30px;
    }
  }

  .form-pane {
    flex-basis: 52%;
    min-width: 380px;
    padding: 40px 32px;
  }
}

@media (max-width: 860px) {
  #login-box {
    padding: 20px 16px;
  }

  .auth-shell {
    flex-direction: column;
    min-height: 0;
    max-height: none;
    border-radius: 24px;
  }

  .brand-pane {
    display: none;
  }

  .form-pane {
    flex: 1 1 auto;
    min-width: 0;
    width: 100%;
    padding: 32px 22px 28px;
    overflow: visible;
  }

  .mobile-brand {
    display: flex;
  }

  .form-head h2 {
    font-size: 23px;
  }

  .legal {
    position: static;
    margin-top: 20px;
  }
}

@media (max-width: 420px) {
  .auth-shell {
    border-radius: 20px;
  }

  .form-pane {
    padding: 26px 18px 22px;
  }

  .domain-picker {
    max-width: 132px;
    padding-left: 8px;
  }
}

</style>
