<template>
  <div class="header">
    <div class="header-btn">
      <hanburger :is-active="!uiStore.asideShow" @click="changeAside" />
      <span class="breadcrumb-item">{{ $t(route.meta.title) }}</span>
    </div>

    <div class="header-search">
      <email-search
        v-if="showInboxSearch"
        :store="emailStore"
        :search-options="inboxSearchOptions"
        @search="returnToList('email')"
        @reset="returnToList('email')"
      />
      <email-search
        v-else-if="showSentSearch"
        :store="sendStore"
        :search-options="sentSearchOptions"
        @search="returnToList('send')"
        @reset="returnToList('send')"
      />
      <all-email-search
        v-else-if="showAllMailSearch"
        @search="returnToList('all-email')"
        @reset="returnToList('all-email')"
      />
    </div>

    <div class="toolbar">
      <div v-perm="'email:send'" class="writer-box">
        <button
          type="button"
          class="toolbar-icon-btn writer-mobile"
          :aria-label="$t('compose')"
          :title="$t('compose')"
          @click="openSend"
        >
          <Icon icon="hugeicons:quill-write-01" width="19" height="19" />
        </button>
      </div>

      <el-tooltip :content="$t('switchTheme')" placement="bottom" :show-after="400">
        <button
          type="button"
          class="toolbar-icon-btn"
          :aria-label="$t('switchTheme')"
          @click="toggleDark"
        >
          <Icon v-if="uiStore.dark" icon="mingcute:sun-fill" width="18" height="18" />
          <Icon v-else icon="solar:moon-linear" width="18" height="18" />
        </button>
      </el-tooltip>

      <el-dropdown
        ref="userDropdownRef"
        trigger="click"
        :teleported="false"
        popper-class="detail-dropdown"
        @visible-change="userCardVisible = $event"
      >
        <div class="avatar-trigger" :class="{ 'is-open': userCardVisible }">
          <div class="avatar-badge">
            {{ formatName(userStore.user.email) }}
          </div>
          <span class="avatar-name">{{ userStore.user.name || userStore.user.email }}</span>
          <Icon class="chevron-icon" icon="mingcute:down-small-fill" width="18" height="18" />
        </div>
        <template #dropdown>
          <div class="user-details">
            <div class="user-card-head">
              <div class="details-avatar">
                {{ formatName(userStore.user.email) }}
              </div>
              <div class="user-meta">
                <div class="user-name-row">
                  <span class="user-name">{{ userStore.user.name }}</span>
                  <el-tag size="small" effect="plain" round>{{ userStore.user.role.name }}</el-tag>
                </div>
                <button type="button" class="detail-email" :title="$t('copyAddress')" @click="copyEmail(userStore.user.email)">
                  <span>{{ userStore.user.email }}</span>
                  <svg class="copy-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                    <rect x="9" y="9" width="12" height="12" rx="2.5" />
                    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                  </svg>
                </button>
              </div>
            </div>

            <div class="action-info">
              <div class="quota-row">
                <span class="quota-label">{{ $t('sendCount') }}</span>
                <div class="quota-val">
                  <span v-if="sendCount" class="quota-num">{{ sendCount }}</span>
                  <el-tag size="small" effect="light" round>{{ sendType }}</el-tag>
                </div>
              </div>
              <div class="quota-row">
                <span class="quota-label">{{ $t('accountCount') }}</span>
                <div class="quota-val">
                  <el-tag v-if="settingStore.settings.manyEmail || settingStore.settings.addEmail" size="small" type="info" effect="light" round>
                    {{ $t('disabled') }}
                  </el-tag>
                  <span v-else-if="accountCount && hasPerm('account:add')" class="quota-num">
                    {{ $t('totalUserAccount', { msg: accountCount }) }}
                  </span>
                  <el-tag v-else-if="!accountCount && hasPerm('account:add')" size="small" effect="light" round>
                    {{ $t('unlimited') }}
                  </el-tag>
                  <el-tag v-else-if="!hasPerm('account:add')" size="small" type="info" effect="light" round>
                    {{ $t('unauthorized') }}
                  </el-tag>
                </div>
              </div>
            </div>

            <div class="card-footer">
              <button type="button" class="footer-btn" @click="goSettings">
                <Icon icon="fluent:settings-48-regular" width="16" height="16" />
                <span>{{ $t('settings') }}</span>
              </button>
              <el-button class="logout-btn" type="primary" plain :loading="logoutLoading" @click="clickLogout">
                {{ $t('logOut') }}
              </el-button>
            </div>
          </div>
        </template>
      </el-dropdown>
    </div>
  </div>
</template>

<script setup>
import router from "@/router";
import hanburger from '@/components/hamburger/index.vue'
import { logout } from "@/request/login.js";
import { Icon } from "@iconify/vue";
import { useUiStore } from "@/store/ui.js";
import { useUserStore } from "@/store/user.js";
import { useRoute } from "vue-router";
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { useSettingStore } from "@/store/setting.js";
import { hasPerm } from "@/perm/perm.js"
import { useI18n } from "vue-i18n";
import { setExtend } from "@/utils/day.js"
import emailSearch from '@/components/email-search/index.vue'
import allEmailSearch from '@/components/all-email-search/index.vue'
import { useEmailStore } from '@/store/email.js'
import { useSendStore } from '@/store/send.js'

const { t } = useI18n();
const route = useRoute();
const settingStore = useSettingStore();
const userStore = useUserStore();
const uiStore = useUiStore();
const emailStore = useEmailStore()
const sendStore = useSendStore()
const logoutLoading = ref(false)
const userDropdownRef = ref(null)
const userCardVisible = ref(false)
const outsidePointerEvents = ['mousedown', 'pointerup', 'mouseup', 'click', 'pointercancel']
let blockOutsideClick = false

const inboxSearchOptions = computed(() => [
  { label: t('subject'), type: 'subject' },
  { label: t('searchSummaryContent'), type: 'content' },
  { label: t('sender'), type: 'sender' },
  { label: t('searchSenderAddress'), type: 'senderAddress' },
])
const sentSearchOptions = computed(() => [
  { label: t('subject'), type: 'subject' },
  { label: t('searchSummaryContent'), type: 'content' },
  { label: t('searchRecipientAddress'), type: 'recipientAddress' },
])
const showInboxSearch = computed(() =>
  route.meta.name === 'email' || isMailboxDetail('inbox')
)
const showSentSearch = computed(() =>
  route.meta.name === 'send' || isMailboxDetail('sent')
)
const showAllMailSearch = computed(() =>
  route.meta.name === 'all-email' || isMailboxDetail('all-mail')
)

function isMailboxDetail(mailbox) {
  return route.meta.name === 'content' && route.params.mailbox === mailbox
}

function returnToList(listName) {
  if (route.meta.name !== 'content') return
  router.push({ name: listName })
}

function toggleDark() {
  const nextIsDark = !uiStore.dark
  document.documentElement.classList.toggle('dark', nextIsDark)
  const isMobile = !window.matchMedia("(pointer: fine) and (hover: hover)").matches
  document.getElementById('theme-color-meta')?.setAttribute(
    'content',
    nextIsDark ? '#11131a' : (isMobile ? '#FFFFFF' : '#F6F7FB')
  )
  uiStore.dark = nextIsDark
}

function goSettings() {
  userDropdownRef.value?.handleClose()
  router.push({ name: 'setting' })
}

const accountCount = computed(() => {
  return userStore.user.role.accountCount
})

const sendType = computed(() => {
  if (settingStore.settings.send === 1) {
    return t('disabled')
  }
  if (!hasPerm('email:send')) {
    return t('unauthorized')
  }
  if (userStore.user.role.sendType === 'ban') {
    return t('sendBanned')
  }
  if (userStore.user.role.sendType === 'internal') {
    return t('sendInternal')
  }
  if (!userStore.user.role.sendCount) {
    return t('unlimited')
  }
  if (userStore.user.role.sendType === 'day') {
    return t('daily')
  }
  if (userStore.user.role.sendType === 'count') {
    return t('total')
  }
})

const sendCount = computed(() => {
  if (!hasPerm('email:send')) {
    return null
  }
  if (userStore.user.role.sendType === 'ban') {
    return null
  }
  if (userStore.user.role.sendType === 'internal') {
    return null
  }
  if (!userStore.user.role.sendCount) {
    return null
  }
  if (settingStore.settings.send === 1) {
    return null
  }
  return userStore.user.sendCount + '/' + userStore.user.role.sendCount
})

async function copyEmail(email) {
  try {
    await navigator.clipboard.writeText(email);
    ElMessage({
      message: t('copySuccessMsg'),
      type: 'success',
      plain: true,
    })
  } catch (err) {
    console.error(`${t('copyFailMsg')}:`, err);
    ElMessage({
      message: t('copyFailMsg'),
      type: 'error',
      plain: true,
    })
  }
}

function changeLang(lang) {
  setExtend(lang === 'en' ? 'en' : 'zh-cn')
  settingStore.lang = lang
}

function openSend() {
  uiStore.writerRef.open()
}

function changeAside() {
  uiStore.asideShow = !uiStore.asideShow
}

function clickLogout() {
  logoutLoading.value = true
  logout().then(() => {
    localStorage.removeItem("token")
    router.replace('/login')
  }).finally(() => {
    logoutLoading.value = false
  })
}

function formatName(email) {
  return email?.[0]?.toUpperCase() || ''
}

function isInsideUserCard(target) {
  const element = target instanceof Element ? target : target?.parentElement
  if (!(element instanceof Element)) return false
  if (userDropdownRef.value?.$el?.contains(element)) return true
  return !!element.closest('.detail-dropdown')
}

function handleUserCardPointerDown(event) {
  blockOutsideClick = userCardVisible.value && !isInsideUserCard(event.target)
  if (!blockOutsideClick) return

  event.preventDefault()
  event.stopPropagation()
  userDropdownRef.value?.handleClose()
}

function handleUserCardPointerEvent(event) {
  if (!blockOutsideClick) return
  event.preventDefault()
  event.stopPropagation()
  if (event.type === 'pointerup' || event.type === 'pointercancel') {
    setTimeout(() => {
      blockOutsideClick = false
    })
  }
}

onMounted(() => {
  document.addEventListener('pointerdown', handleUserCardPointerDown, true)
  outsidePointerEvents.forEach(type => {
    document.addEventListener(type, handleUserCardPointerEvent, true)
  })
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', handleUserCardPointerDown, true)
  outsidePointerEvents.forEach(type => {
    document.removeEventListener(type, handleUserCardPointerEvent, true)
  })
})
</script>

<style>
.detail-dropdown {
  color: var(--el-text-color-primary) !important;
}
</style>

<style lang="scss" scoped>
.header {
  display: flex;
  align-items: center;
  height: 100%;
  gap: 12px;
  padding-right: 14px;
  position: relative;

  @media (max-width: 767px) {
    gap: 6px;
    padding-right: 10px;
  }
}

.header-btn {
  display: inline-flex;
  align-items: center;
  height: 100%;
  min-width: 0;
  flex-shrink: 0;

  @media (max-width: 767px) {
    flex: 1;
  }
}

.breadcrumb-item {
  font-weight: 600;
  font-size: 15px;
  letter-spacing: -0.01em;
  color: var(--el-text-color-primary);
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.header-search {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0 8px;

  @media (max-width: 767px) {
    flex: 0 0 auto;
    padding: 0;
  }
}

.toolbar {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
  flex-shrink: 0;
}

.writer-box {
  display: none;

  @media (max-width: 767px) {
    display: flex;
    align-items: center;
  }
}

.toolbar-icon-btn {
  width: 34px;
  height: 34px;
  border-radius: 9px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--regular-text-color);
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease;

  &:hover {
    background: var(--base-fill);
    color: var(--el-text-color-primary);
  }

  &.writer-mobile {
    color: var(--el-color-primary);
    background: var(--el-color-primary-light-9);

    &:hover {
      background: var(--el-color-primary-light-8);
    }
  }
}

.avatar-trigger {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 36px;
  padding: 3px 8px 3px 4px;
  border-radius: 10px;
  cursor: pointer;
  transition: background-color 0.15s ease;

  &:hover,
  &.is-open {
    background: var(--base-fill);
  }

  .avatar-badge {
    width: 28px;
    height: 28px;
    border-radius: 8px;
    background: linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%);
    color: #ffffff;
    font-size: 13px;
    font-weight: 600;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  .avatar-name {
    max-width: 110px;
    font-size: 13px;
    font-weight: 500;
    color: var(--el-text-color-primary);
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;

    @media (max-width: 900px) {
      display: none;
    }
  }

  .chevron-icon {
    color: var(--secondary-text-color);
    transition: transform 0.15s ease;
  }

  &.is-open .chevron-icon {
    transform: rotate(180deg);
  }
}

.user-details {
  width: 284px;
  padding: 14px;
  font-size: 13px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.user-card-head {
  display: flex;
  align-items: center;
  gap: 12px;

  .details-avatar {
    width: 42px;
    height: 42px;
    border-radius: 12px;
    background: linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%);
    color: #ffffff;
    font-size: 17px;
    font-weight: 600;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  .user-meta {
    min-width: 0;
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 3px;
  }

  .user-name-row {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;

    .user-name {
      font-size: 14px;
      font-weight: 600;
      color: var(--el-text-color-primary);
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
  }

  .detail-email {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    max-width: 100%;
    padding: 0;
    color: var(--regular-text-color);
    font-size: 12px;
    cursor: pointer;
    transition: color 0.15s ease;

    span {
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }

    .copy-svg {
      width: 13px;
      height: 13px;
      flex-shrink: 0;
      opacity: 0.65;
    }

    &:hover {
      color: var(--el-color-primary);

      .copy-svg {
        opacity: 1;
      }
    }
  }
}

.action-info {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--surface-subtle);
  border: 1px solid var(--el-border-color-lighter);

  .quota-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .quota-label {
    color: var(--regular-text-color);
    font-size: 12.5px;
  }

  .quota-val {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }

  .quota-num {
    font-weight: 600;
    font-size: 12.5px;
    color: var(--el-text-color-primary);
    font-variant-numeric: tabular-nums;
  }
}

.card-footer {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;

  .footer-btn {
    height: 32px;
    border-radius: 8px;
    border: 1px solid var(--light-border-color);
    background: var(--el-bg-color);
    color: var(--el-text-color-primary);
    font-size: 13px;
    font-weight: 500;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    cursor: pointer;
    transition: background-color 0.15s ease, border-color 0.15s ease;

    &:hover {
      background: var(--surface-subtle);
      border-color: var(--dark-border);
    }
  }

  .logout-btn {
    height: 32px;
    width: 100%;
    margin: 0;
  }
}

.el-tooltip__trigger:first-child:focus-visible {
  outline: unset;
}
</style>
