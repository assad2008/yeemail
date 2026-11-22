<template>
  <div class="box">
    <div class="header-actions">
      <div class="actions-left">
        <el-tooltip :content="`${$t('back')} (Esc)`" placement="bottom" :show-after="400">
          <button type="button" class="bar-btn back-btn" @click="handleBack">
            <Icon icon="material-symbols-light:arrow-back-ios-new" width="16" height="16" />
            <span class="btn-label">{{ $t('back') }}</span>
          </button>
        </el-tooltip>

        <span class="bar-divider"></span>

        <el-tooltip v-if="emailStore.contentData.showStar" :content="$t('star')" placement="bottom" :show-after="400">
          <button type="button" class="bar-icon-btn" @click="changeStar" :aria-label="$t('star')">
            <Icon v-if="email.isStar" icon="fluent-color:star-16" width="19" height="19"/>
            <Icon v-else icon="solar:star-line-duotone" width="18" height="18"/>
          </button>
        </el-tooltip>

        <el-tooltip v-if="isDeletedMailbox && hasPerm('email:delete')" :content="$t('restore')" placement="bottom" :show-after="400">
          <button type="button" class="bar-icon-btn" @click="handleRestore" :aria-label="$t('restore')">
            <Icon icon="mdi:restore" width="18" height="18"/>
          </button>
        </el-tooltip>

        <el-tooltip :content="$t('downloadRaw')" placement="bottom" :show-after="400">
          <button type="button" class="bar-icon-btn" @click="downloadRaw" :aria-label="$t('downloadRaw')">
            <Icon icon="system-uicons:push-down" width="17" height="17"/>
          </button>
        </el-tooltip>

        <el-tooltip v-if="hasPerm('email:delete')" :content="isDeletedMailbox ? $t('deletePermanently') : $t('delete')" placement="bottom" :show-after="400">
          <button type="button" class="bar-icon-btn bar-icon-danger" @click="handleDelete" :aria-label="isDeletedMailbox ? $t('deletePermanently') : $t('delete')">
            <Icon :icon="isDeletedMailbox ? 'mdi:delete-forever-outline' : 'uiw:delete'" width="15" height="15"/>
          </button>
        </el-tooltip>
      </div>

      <div class="actions-right" v-if="emailStore.contentData.showReply" v-perm="'email:send'">
        <button type="button" class="pill-action-btn primary-pill" @click="openReply">
          <Icon icon="fluent-mdl2:reply" width="15" height="15" />
          <span>{{ $t('reply') }}</span>
        </button>
        <button type="button" class="pill-action-btn" @click="openForward">
          <Icon icon="iconoir:arrow-up-right" width="16" height="16" />
          <span>{{ $t('forward') }}</span>
        </button>
      </div>
    </div>

    <el-scrollbar class="scrollbar">
      <div class="container">
        <h1 class="email-title">
          {{ email.subject || `(${$t('noSubject')})` }}
        </h1>

        <div class="content">
          <div class="email-info">
            <div class="sender-card">
              <div class="sender-avatar" :style="senderAvatarStyle">
                {{ senderInitial }}
              </div>
              <div class="sender-details">
                <div class="sender-top">
                  <div class="send-name" ref="sendNameRef" :class="{ 'is-wrapped': senderWrapped }">
                    <span class="send-name-title">{{ email.name || email.sendEmail }}</span>
                    <button
                      v-if="email.sendEmail"
                      type="button"
                      class="send-email"
                      :title="$t('copyAddress')"
                      @click="copySenderEmail(email.sendEmail)"
                    >
                      &lt;{{ email.sendEmail }}&gt;
                    </button>
                    <span class="sent-via" v-if="sentViaEmail">
                      <el-tooltip effect="dark" :content="$t('sentVia', { email: sentViaEmail })">
                        <span>
                          <el-tag size="small" effect="plain" round disable-transitions>{{ $t('sentViaTag') }}</el-tag>
                        </span>
                      </el-tooltip>
                    </span>
                  </div>
                  <div class="date">{{ formatDetailDate(email.createTime) }}</div>
                </div>

                <div class="address-meta">
                  <div class="receive">
                    <span class="source">{{ $t('recipient') }}</span>
                    <span class="receive-email">{{ formateReceive(email.recipient) }}</span>
                  </div>
                  <div class="receive" v-if="ccText">
                    <span class="source">{{ $t('cc') }}</span>
                    <span class="receive-email">{{ ccText }}</span>
                  </div>
                </div>
              </div>
            </div>

            <el-alert v-if="email.status === 3" :closable="false" :title="toMessage(email.message)" class="email-msg" type="error" show-icon />
            <el-alert v-if="email.status === 4" :closable="false" :title="$t('complained')" class="email-msg" type="warning" show-icon />
            <el-alert v-if="email.status === 5" :closable="false" :title="$t('delayed')" class="email-msg" type="warning" show-icon />
          </div>

          <div class="body-surface" :class="[!email.attList?.length ? 'bottom-distance' : '', email.content ? 'is-html' : 'is-text']">
            <el-scrollbar class="htm-scrollbar">
              <ShadowHtml class="shadow-html" :html="formatImage(email.content)" v-if="email.content" />
              <pre v-else class="email-text">{{ email.text }}</pre>
            </el-scrollbar>
          </div>

          <div class="att" v-if="email.attList?.length > 0">
            <div class="att-title">
              <span class="att-heading">{{ $t('attachments') }}</span>
              <span class="att-count">{{ $t('attCount', { total: email.attList.length }) }}</span>
            </div>
            <div class="att-box">
              <div class="att-item" v-for="att in email.attList" :key="att.attId">
                <div class="att-icon" @click="showImage(att.key)">
                  <Icon v-bind="getIconByName(att.filename)" />
                </div>
                <div class="att-meta" @click="showImage(att.key)">
                  <div class="att-name" :title="att.filename">{{ att.filename }}</div>
                  <div class="att-size">{{ formatBytes(att.size) }}</div>
                </div>
                <div class="opt-icon">
                  <el-tooltip v-if="isImage(att.filename)" :content="$t('preview')" placement="top" :show-after="350">
                    <button type="button" class="att-opt-btn" @click="showImage(att.key)">
                      <Icon icon="hugeicons:view" width="18" height="18" />
                    </button>
                  </el-tooltip>
                  <a class="att-opt-btn" :href="cvtR2Url(att.key)" download>
                    <Icon icon="system-uicons:push-down" width="18" height="18"/>
                  </a>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </el-scrollbar>

    <el-image-viewer
      v-if="showPreview"
      :url-list="srcList"
      show-progress
      @close="showPreview = false"
    />
  </div>
</template>

<script setup>
import ShadowHtml from '@/components/shadow-html/index.vue'
import { computed, reactive, ref, watch, onMounted, onUnmounted, nextTick } from "vue";
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { emailDelete, emailRaw, emailRead, emailTrashDelete, emailTrashRestore } from "@/request/email.js";
import { Icon } from "@iconify/vue";
import { useEmailStore } from "@/store/email.js";
import { useAccountStore } from "@/store/account.js";
import { formatDetailDate } from "@/utils/day.js";
import { starAdd, starCancel } from "@/request/star.js";
import { getExtName, formatBytes } from "@/utils/file-utils.js";
import { cvtR2Url, toOssDomain } from "@/utils/convert.js";
import { getIconByName } from "@/utils/icon-utils.js";
import { useSettingStore } from "@/store/setting.js";
import { allEmailDelete } from "@/request/all-email.js";
import { useUiStore } from "@/store/ui.js";
import { hasPerm } from "@/perm/perm.js";
import { useI18n } from "vue-i18n";
import { EmailUnreadEnum } from "@/enums/email-enum.js";

const { t } = useI18n()
const uiStore = useUiStore();
const settingStore = useSettingStore();
const accountStore = useAccountStore();
const emailStore = useEmailStore();
const router = useRouter()
const sendNameRef = ref(null)
const senderWrapped = ref(false)
let senderResizeObserver = null

const showPreview = ref(false)
const srcList = reactive([])

const email = computed(() => emailStore.contentData.email || {
  emailId: 0,
  attList: [],
  content: '',
  text: '',
  recipient: '[]',
})

const isDeletedMailbox = computed(() => emailStore.contentData.delType === 'deleted')

const ccText = computed(() => formateReceive(email.value.cc))

const senderInitial = computed(() => {
  const source = (email.value.name || email.value.sendEmail || '?').trim()
  return source[0]?.toUpperCase() || '?'
})

const avatarPalettes = [
  { bg: 'rgba(79, 70, 229, 0.14)', fg: '#4f46e5' },
  { bg: 'rgba(14, 165, 233, 0.14)', fg: '#0284c7' },
  { bg: 'rgba(16, 185, 129, 0.14)', fg: '#059669' },
  { bg: 'rgba(139, 92, 246, 0.14)', fg: '#7c3aed' },
  { bg: 'rgba(245, 158, 11, 0.16)', fg: '#d97706' },
  { bg: 'rgba(236, 72, 153, 0.14)', fg: '#db2777' },
]

const senderAvatarStyle = computed(() => {
  const key = String(email.value.sendEmail || email.value.name || '')
  let hash = 0
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0
  }
  const palette = avatarPalettes[hash % avatarPalettes.length]
  return {
    background: palette.bg,
    color: palette.fg,
  }
})

const sentViaEmail = computed(() => {
  const raw = String(email.value.senderEmail || '').trim()
  if (!raw) return ''
  const matched = raw.match(/<([^>]+)>/)
  const address = (matched ? matched[1] : raw).trim()
  if (!address || address.toLowerCase() === String(email.value.sendEmail || '').trim().toLowerCase()) return ''
  return address
})

watch(() => accountStore.currentAccountId, () => {
  handleBack()
})

let readRequesting = false

async function copySenderEmail(addr) {
  try {
    await navigator.clipboard.writeText(addr)
    ElMessage({
      message: t('copySuccessMsg'),
      type: 'success',
      plain: true,
    })
  } catch (err) {
    ElMessage({
      message: t('copyFailMsg'),
      type: 'error',
      plain: true,
    })
  }
}

async function downloadRaw() {
  if (!email.value?.emailId) {
    return
  }

  try {
    const blob = await emailRaw(email.value.emailId, isDeletedMailbox.value)
    if (blob.type?.includes('application/json')) {
      const text = await blob.text()
      let message = t('rawDownloadFail')
      try {
        message = JSON.parse(text)?.message || message
      } catch (e) {
      }
      throw new Error(message)
    }
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    const name = String(email.value.subject || 'message')
        .replace(/[\\/:*?"<>|]/g, '_')
        .slice(0, 80) || 'message'
    link.href = url
    link.download = `${name}.eml`
    document.body.appendChild(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  } catch (e) {
    console.error(e)
    ElMessage({ message: e?.message || t('rawDownloadFail'), type: 'error', plain: true })
  }
}

function contentWidth(el) {
  const range = document.createRange()
  range.selectNodeContents(el)
  const width = range.getBoundingClientRect().width
  range.detach()
  return width
}

function updateSenderWrap() {
  const root = sendNameRef.value
  if (!root) return
  const name = root.querySelector('.send-name-title')
  const mail = root.querySelector('.send-email')
  const tag = root.querySelector('.sent-via')
  if (!name || !mail) {
    senderWrapped.value = false
    return
  }
  const gap = 6
  let need = contentWidth(name) + gap + contentWidth(mail)
  if (tag) need += gap + contentWidth(tag)
  senderWrapped.value = need > root.clientWidth + 0.5
}

function tryMarkRead() {
  if (!emailStore.contentData.showUnread || readRequesting) return
  const current = email.value
  if (!current?.emailId || current.unread !== EmailUnreadEnum.UNREAD) return

  const full = emailStore.detailMap[current.emailId]
  const detailReady = !!full || !!(current.content || current.text)
  if (!detailReady) return

  readRequesting = true
  const emailId = current.emailId
  current.unread = EmailUnreadEnum.READ
  if (emailStore.detailMap[emailId]) {
    emailStore.detailMap[emailId].unread = EmailUnreadEnum.READ
  }
  emailStore.markListRead(emailId)
  emailRead([emailId]).finally(() => {
    readRequesting = false
  })
}

watch(
  () => [
    email.value?.emailId,
    email.value?.content,
    email.value?.text,
    emailStore.detailMap[email.value?.emailId]
  ],
  () => tryMarkRead(),
  { flush: 'post' }
)

watch(
  () => [email.value?.name, email.value?.sendEmail, sentViaEmail.value],
  () => nextTick(updateSenderWrap)
)

onMounted(() => {
  tryMarkRead()
  window.addEventListener('keydown', handleKeyDown);
  senderResizeObserver = new ResizeObserver(() => updateSenderWrap())
  if (sendNameRef.value) senderResizeObserver.observe(sendNameRef.value)
  nextTick(updateSenderWrap)
})

onUnmounted(() => {
  emailStore.contentData.showUnread = false;
  readRequesting = false
  window.removeEventListener('keydown', handleKeyDown);
  senderResizeObserver?.disconnect()
})

function handleKeyDown(event) {
  if (event.key !== 'Escape') return;
  if (showPreview.value) return;
  if (document.querySelector('.el-message-box')) return;
  const writeBox = document.querySelector('.write-box');
  if (writeBox && writeBox.offsetParent !== null) return;
  handleBack();
}

function openReply() {
  uiStore.writerRef.openReply(email.value)
}

function openForward() {
  uiStore.writerRef.openForward(email.value)
}

function toMessage(message) {
  return message ? JSON.parse(message).message : '';
}

function formatImage(content) {
  content = content || '';
  const domain = settingStore.settings.r2Domain;
  return content.replace(/{{domain}}/g, toOssDomain(domain) + '/');
}

function showImage(key) {
  if (!isImage(key)) return;
  const url = cvtR2Url(key)
  srcList.length = 0
  srcList.push(url)
  showPreview.value = true
}

function isImage(filename) {
  return ['png', 'jpg', 'jpeg', 'bmp', 'gif', 'jfif'].includes(getExtName(filename))
}

function formateReceive(recipient) {
  if (!recipient) return ''
  recipient = JSON.parse(recipient)
  return recipient.map(item => item.address).join(', ')
}

function changeStar() {
  if (email.value.isStar) {
    email.value.isStar = 0;
    starCancel(email.value.emailId).then(() => {
      email.value.isStar = 0;
      emailStore.cancelStarEmailId = email.value.emailId
      setTimeout(() => emailStore.cancelStarEmailId = 0)
      emailStore.starScroll?.deleteEmail([email.value.emailId])
    }).catch((e) => {
      console.error(e)
      email.value.isStar = 1;
    })
  } else {
    email.value.isStar = 1;
    starAdd(email.value.emailId).then(() => {
      email.value.isStar = 1;
      emailStore.addStarEmailId = email.value.emailId
      setTimeout(() => emailStore.addStarEmailId = 0)
      emailStore.starScroll?.addItem(email.value)
    }).catch((e) => {
      console.error(e)
      email.value.isStar = 0;
    })
  }
}

const handleBack = () => {
  router.back()
}

const handleRestore = () => {
  const emailId = email.value.emailId
  if (!emailId) return

  emailTrashRestore([emailId]).then(() => {
    ElMessage({
      message: t('restoreEmailSuccessMsg'),
      type: 'success',
      plain: true,
    })
    emailStore.trashScroll?.deleteEmail?.([emailId])
    emailStore.emailScroll?.refreshList?.()
    emailStore.sendScroll?.refreshList?.()
    router.back()
  })
}

const handleDelete = () => {
  if (isDeletedMailbox.value) {
    ElMessageBox.confirm(t('deletePermanentlyConfirm'), {
      confirmButtonText: t('confirm'),
      cancelButtonText: t('cancel'),
      type: 'warning'
    }).then(() => {
      emailTrashDelete(email.value.emailId).then(() => {
        ElMessage({
          message: t('deletePermanentlySuccessMsg'),
          type: 'success',
          plain: true,
        })
        emailStore.deleteIds = [email.value.emailId]
        router.back()
      })
    })
    return
  }

  ElMessageBox.confirm(t('delEmailConfirm'), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    type: 'warning'
  }).then(() => {
    if (emailStore.contentData.delType === 'logic') {
      emailDelete(email.value.emailId).then(() => {
        ElMessage({
          message: t('delSuccessMsg'),
          type: 'success',
          plain: true,
        })
        emailStore.deleteIds = [email.value.emailId]
      })
    } else {
      allEmailDelete(email.value.emailId).then(() => {
        ElMessage({
          message: t('delSuccessMsg'),
          type: 'success',
          plain: true,
        })
        emailStore.deleteIds = [email.value.emailId]
      })
    }

    router.back()
  })
}
</script>

<style scoped lang="scss">
.box {
  height: 100%;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  background: var(--el-bg-color);
}

.header-actions {
  height: 44px;
  flex-shrink: 0;
  padding: 0 16px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  box-shadow: var(--header-actions-border);
  background: var(--el-bg-color);

  @media (max-width: 767px) {
    padding: 0 10px;
  }
}

.actions-left,
.actions-right {
  display: flex;
  align-items: center;
  gap: 6px;
}

.bar-divider {
  width: 1px;
  height: 16px;
  background: var(--light-border-color);
  margin: 0 2px;
}

.bar-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 30px;
  padding: 0 10px 0 7px;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 500;
  color: var(--regular-text-color);
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease;

  &:hover {
    background: var(--base-fill);
    color: var(--el-text-color-primary);
  }

  .btn-label {
    @media (max-width: 640px) {
      display: none;
    }
  }
}

.bar-icon-btn {
  width: 30px;
  height: 30px;
  border-radius: 8px;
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

  &.bar-icon-danger:hover {
    background: rgba(239, 68, 68, 0.1);
    color: #ef4444;
  }
}

.pill-action-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding: 0 12px;
  border-radius: 8px;
  border: 1px solid var(--light-border-color);
  background: var(--el-bg-color);
  color: var(--el-text-color-primary);
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease;

  &:hover {
    background: var(--surface-subtle);
    border-color: var(--dark-border);
  }

  &.primary-pill {
    background: var(--el-color-primary-light-9);
    border-color: transparent;
    color: var(--el-color-primary);

    &:hover {
      background: var(--el-color-primary-light-8);
    }
  }

  @media (max-width: 540px) {
    padding: 0 9px;
    span {
      display: none;
    }
  }
}

.scrollbar {
  flex: 1;
  min-height: 0;
  width: 100%;
}

.container {
  width: 80%;
  margin: 0 auto;
  font-size: 14px;
  padding: 24px 0 36px;

  @media (max-width: 1023px) {
    width: 100%;
    padding: 16px 16px 28px;
  }

  .email-title {
    font-size: 21px;
    font-weight: 700;
    line-height: 1.35;
    letter-spacing: -0.015em;
    color: var(--el-text-color-primary);
    margin: 0 0 18px;
    word-break: break-word;

    @media (max-width: 767px) {
      font-size: 18px;
      margin-bottom: 14px;
    }
  }

  .content {
    display: flex;
    flex-direction: column;
  }

  .email-info {
    margin-bottom: 20px;

    .sender-card {
      display: flex;
      align-items: flex-start;
      gap: 13px;
      padding: 14px 16px;
      border-radius: 12px;
      background: var(--surface-subtle);
      border: 1px solid var(--el-border-color-lighter);
    }

    .sender-avatar {
      width: 40px;
      height: 40px;
      border-radius: 11px;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 16px;
      font-weight: 700;
      flex-shrink: 0;
    }

    .sender-details {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .sender-top {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;

      @media (max-width: 640px) {
        flex-direction: column;
        gap: 3px;
      }
    }

    .send-name {
      min-width: 0;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      column-gap: 6px;
      row-gap: 2px;

      .send-name-title {
        font-size: 14.5px;
        font-weight: 600;
        color: var(--el-text-color-primary);
      }

      .send-email {
        font-size: 13px;
        color: var(--secondary-text-color);
        max-width: 100%;
        overflow-wrap: anywhere;
        text-align: left;
        cursor: pointer;
        transition: color 0.15s ease;

        &:hover {
          color: var(--el-color-primary);
        }
      }

      &.is-wrapped {
        .send-name-title { order: 1; }
        .sent-via { order: 2; }
        .send-email {
          order: 3;
          flex-basis: 100%;
        }
      }
    }

    .date {
      font-size: 12.5px;
      color: var(--secondary-text-color);
      white-space: nowrap;
      flex-shrink: 0;
      font-variant-numeric: tabular-nums;
      padding-top: 2px;
    }

    .address-meta {
      display: flex;
      flex-direction: column;
      gap: 3px;
      font-size: 12.5px;
    }

    .receive {
      display: flex;
      align-items: baseline;
      gap: 8px;

      .source {
        white-space: nowrap;
        color: var(--secondary-text-color);
        font-weight: 500;
        flex-shrink: 0;
      }

      .receive-email {
        color: var(--regular-text-color);
        word-break: break-word;
      }
    }

    .email-msg {
      max-width: 480px;
      width: fit-content;
      margin-top: 12px;
      border-radius: 10px;
    }
  }

  .body-surface {
    border-radius: 12px;
    border: 1px solid var(--el-border-color-lighter);
    overflow: hidden;

    &.is-html {
      background: #ffffff;
      padding: 18px 20px;

      @media (max-width: 767px) {
        padding: 12px;
      }
    }

    &.is-text {
      background: var(--el-bg-color);
      padding: 20px 22px;

      @media (max-width: 767px) {
        padding: 14px;
      }
    }
  }

  .att {
    margin-top: 24px;
    border: 1px solid var(--light-border-color);
    background: var(--surface-subtle);
    padding: 16px;
    border-radius: 12px;

    .att-title {
      margin-bottom: 12px;
      display: flex;
      align-items: center;
      justify-content: space-between;

      .att-heading {
        font-size: 13.5px;
        font-weight: 600;
        color: var(--el-text-color-primary);
      }

      .att-count {
        font-size: 12px;
        color: var(--secondary-text-color);
      }
    }

    .att-box {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
      gap: 10px;
    }

    .att-item {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 10px 12px;
      border-radius: 10px;
      background: var(--surface-card);
      border: 1px solid var(--el-border-color-lighter);
      cursor: pointer;
      transition: border-color 0.15s ease, box-shadow 0.15s ease;

      &:hover {
        border-color: var(--light-border);
      }

      .att-icon {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
      }

      .att-meta {
        flex: 1;
        min-width: 0;
      }

      .att-name {
        font-size: 13px;
        font-weight: 500;
        color: var(--el-text-color-primary);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .att-size {
        font-size: 11.5px;
        color: var(--secondary-text-color);
        margin-top: 1px;
      }

      .opt-icon {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        flex-shrink: 0;
      }

      .att-opt-btn {
        width: 28px;
        height: 28px;
        border-radius: 7px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        color: var(--regular-text-color);
        cursor: pointer;
        text-decoration: none;
        transition: background-color 0.15s ease, color 0.15s ease;

        &:hover {
          background: var(--base-fill);
          color: var(--el-color-primary);
        }
      }
    }
  }
}

.shadow-html::after {
  content: "";
  position: absolute;
  inset: 0;
  background: var(--message-block-color);
  pointer-events: none;
}

.email-text {
  font-family: inherit;
  font-size: 14px;
  line-height: 1.7;
  color: var(--el-text-color-primary);
  white-space: pre-wrap;
  word-break: break-word;
  margin: 0;
}

.bottom-distance {
  margin-bottom: 12px;
}
</style>
