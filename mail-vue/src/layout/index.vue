<template>
  <el-container class="layout">
    <el-aside
        class="aside"
        :class="asideClasses">
      <Aside :collapsed="isDesktopCollapsed" />
    </el-aside>
    <div
        :class="(uiStore.asideShow && isMobile) ? 'overlay-show' : 'overlay-hide'"
        @click="uiStore.asideShow = false"
    ></div>
    <el-container class="main-container">
      <el-main>
        <el-header>
          <Header />
        </el-header>
        <Main />
      </el-main>
    </el-container>
  </el-container>
  <writer ref="writerRef" />
</template>

<script setup>
import Aside from '@/layout/aside/index.vue'
import Header from '@/layout/header/index.vue'
import Main from '@/layout/main/index.vue'
import { computed, ref, onMounted, onBeforeUnmount, watch } from 'vue'
import { useUiStore } from "@/store/ui.js";
import { useEmailStore, UNREAD_PING_KEY } from "@/store/email.js";
import { useSettingStore } from "@/store/setting.js";
import { useAiStore } from "@/store/ai.js";
import { useForwardSourceStore } from "@/store/forward-source.js";
import { useI18n } from "vue-i18n";
import { hasPerm } from "@/perm/perm.js";
import writer from '@/layout/write/index.vue'
import router from "@/router/index.js";
import { emailDetail } from "@/request/email.js";
import { inboxWs, isAutoRefreshEnabled } from "@/websocket/client.js";
import { isNotifyEnabled, showMailNotification } from "@/utils/notify.js";
import { setFaviconBadge } from "@/utils/badge.js";
import { flushPendingSends } from "@/utils/send-queue.js";

const uiStore = useUiStore();
const emailStore = useEmailStore();
const settingStore = useSettingStore();
const aiStore = useAiStore();
const forwardSourceStore = useForwardSourceStore();
const { t } = useI18n();
const writerRef = ref({})
const isMobile = ref(window.innerWidth < 1025)
const isDesktopCollapsed = computed(() => !isMobile.value && !uiStore.asideShow)
const asideClasses = computed(() => {
  if (isMobile.value) {
    return uiStore.asideShow ? 'aside-mobile-show' : 'aside-mobile-hide'
  }
  return uiStore.asideShow ? 'aside-desktop-expanded' : 'aside-desktop-collapsed'
})

const handleResize = () => {
  const nextMobile = window.innerWidth < 1025
  if (nextMobile !== isMobile.value) {
    isMobile.value = nextMobile
    uiStore.asideShow = !nextMobile
  }
}

// 标签页标题与 favicon 上的未读数
function applyUnreadBadge() {
  const count = Number(emailStore.unreadTotal || 0)
  const base = settingStore.settings.title || 'Cloud Mail'
  document.title = count > 0 ? `(${count}) ${base}` : base
  setFaviconBadge(count)
}

function onMailPush(payload) {
  // 入站 AI 分析完成：只更新本地元数据，不重复拉列表、不弹系统通知。
  if (payload?.type === 'email_ai_updated') {
    aiStore.applyPush(payload)
    const current = emailStore.contentData.email
    if (current && Number(current.emailId) === Number(payload.emailId)) {
      current.ai = payload.meta || current.ai
    }
    return
  }
  // 代收确认信推送：不参与未读角标；向导打开时由向导卡片展示，否则弹一条可点击的通知。
  if (payload?.type === 'source_verify_received') {
    forwardSourceStore.applyVerifyEvent(payload)
    if (!forwardSourceStore.wizardOpen) {
      notifyForwardVerify(payload)
    }
    return
  }
  emailStore.refreshUnread(400)
  if (document.visibilityState === 'visible') {
    return
  }
  if (!isNotifyEnabled()) {
    return
  }
  void notifyMail(payload)
}

// 向导已关闭时收到转发确认信：弹一条常驻通知，点开直接看那封邮件。
function notifyForwardVerify(payload) {
  const code = payload?.verification?.code
  const subject = payload?.verification?.subject
  ElNotification({
    title: t('forwardVerifyReceived'),
    message: [code ? `${t('forwardVerifyCode')}: ${code}` : '', subject].filter(Boolean).join(' · ')
      || t('forwardVerifyEmailMissing'),
    type: 'success',
    duration: 0,
    onClick: () => openEmailInbox(payload?.emailId)
  })
}

async function openEmailInbox(emailId) {
  if (!emailId) {
    router.push({ name: 'email' })
    return
  }
  try {
    const detail = await emailDetail(emailId)
    emailStore.contentData.email = emailStore.toContentEmail(detail)
    emailStore.contentData.delType = 'logic'
    emailStore.contentData.showStar = true
    emailStore.contentData.showReply = false
    emailStore.contentData.showUnread = false
    emailStore.contentData.mailbox = 'inbox'
    router.push({ name: 'content', params: { mailbox: 'inbox' } })
  } catch (e) {
    console.error(e)
    router.push({ name: 'email' })
  }
}

async function notifyMail(payload) {  let detail = null
  try {
    detail = await emailDetail(payload?.emailId)
  } catch (e) {
    console.error(e)
  }

  showMailNotification({
    title: detail?.name || detail?.sendEmail || settingStore.settings.title || 'Cloud Mail',
    body: detail?.subject || '',
    tag: `mail-${payload?.emailId || ''}`,
    onClick: () => {
      if (!detail) {
        router.push({ name: 'email' })
        return
      }
      emailStore.contentData.email = emailStore.toContentEmail(detail)
      emailStore.contentData.delType = 'logic'
      emailStore.contentData.showStar = true
      emailStore.contentData.showReply = true
      emailStore.contentData.showUnread = true
      router.push({ name: 'content', params: { mailbox: 'inbox' } })
    }
  })
}

watch(() => emailStore.unreadTotal, applyUnreadBadge)
watch(() => settingStore.settings.title, applyUnreadBadge)
watch(() => settingStore.settings.autoRefresh, () => {
  inboxWs.sync()
})

// 回到页面/窗口时补拉一次未读角标：网络抖动或后台延迟造成的滞后可以自愈。
function onPageVisible() {
  if (document.visibilityState === 'visible') {
    emailStore.refreshUnread(0)
  }
}

// 其它标签页把邮件标为已读/未读：立刻重算本页标题，避免一个标签页已清零、另一个还挂着旧数字。
function onUnreadPing(event) {
  if (event.key === UNREAD_PING_KEY) {
    emailStore.refreshUnread(0)
  }
}

const handleGlobalKeydown = (event) => {
  if (event.metaKey || event.ctrlKey || event.altKey) return
  if (event.key.toLowerCase() !== 'c') return
  const target = event.target
  if (
    target instanceof HTMLElement &&
    (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
  ) {
    return
  }
  if (document.querySelector('.el-overlay, .search-panel-shell')) return
  const writeBox = document.querySelector('.write-box')
  if (writeBox && writeBox.offsetParent !== null) return
  if (!hasPerm('email:send')) return
  event.preventDefault()
  uiStore.writerRef?.open?.()
}

onMounted(() => {
  uiStore.writerRef = writerRef
  uiStore.asideShow = window.innerWidth > 1024
  window.addEventListener('resize', handleResize)
  window.addEventListener('keydown', handleGlobalKeydown)
  document.addEventListener('visibilitychange', onPageVisible)
  window.addEventListener('focus', onPageVisible)
  window.addEventListener('storage', onUnreadPing)

  // 收件箱实时连接放到布局层：任何页面都能收到新邮件并刷新未读角标。
  inboxWs.start({
    isEnabled: () => isAutoRefreshEnabled(settingStore.settings.autoRefresh),
    onMessage: onMailPush
  })

  emailStore.refreshUnread(0)
  applyUnreadBadge()
  void flushPendingSends()
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', handleResize)
  window.removeEventListener('keydown', handleGlobalKeydown)
  document.removeEventListener('visibilitychange', onPageVisible)
  window.removeEventListener('focus', onPageVisible)
  window.removeEventListener('storage', onUnreadPing)
  inboxWs.stop()
  document.title = settingStore.settings.title || document.title
  setFaviconBadge(0)
})
</script>

<style lang="scss" scoped>
.el-aside {
  width: auto;
  flex-shrink: 0;
  overflow: visible;
  transition: width 200ms cubic-bezier(0.4, 0, 0.2, 1), transform 200ms cubic-bezier(0.4, 0, 0.2, 1);
}

.aside-desktop-expanded {
  width: 232px;
  z-index: 101;
}

.aside-desktop-collapsed {
  width: 64px;
  z-index: 101;
}

.aside-mobile-hide {
  position: fixed;
  top: 0;
  left: 0;
  height: 100%;
  width: 232px;
  z-index: 100;
  transform: translateX(-100%);
  pointer-events: none;
}

.aside-mobile-show {
  position: fixed;
  top: 0;
  left: 0;
  height: 100%;
  width: 232px;
  z-index: 101;
  transform: translateX(0);
  background: var(--aside-backgound);
  box-shadow: var(--shadow-elevated);
}

.layout {
  height: 100%;
  position: fixed;
  width: 100%;
  top: 0;
  left: 0;
  overflow: hidden;
  background: var(--el-bg-color);
}

.main-container {
  flex: 1;
  min-height: 100%;
  min-width: 0;
  background: var(--el-bg-color);
  overflow: hidden;
}

.el-main {
  padding: 0;
  height: 100%;
  overflow: hidden;
}

.el-header {
  height: 56px;
  background: var(--el-bg-color);
  border-bottom: 1px solid var(--light-border-color);
  padding: 0;
  @media (max-width: 767px) {
    height: 52px;
  }
}

.overlay-show {
  position: fixed;
  top: 0;
  left: 0;
  width: 100vw;
  height: 100vh;
  background: rgba(15, 23, 42, 0.4);
  backdrop-filter: blur(2px);
  -webkit-backdrop-filter: blur(2px);
  z-index: 99;
  transition: opacity 220ms ease;
}

.overlay-hide {
  position: fixed;
  pointer-events: none;
  opacity: 0;
  transition: opacity 220ms ease;
}
</style>
