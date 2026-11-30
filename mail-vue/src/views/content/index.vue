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

        <el-tooltip v-if="!isDeletedMailbox && email.unread === EmailUnreadEnum.READ" :content="$t('markAsUnread')" placement="bottom" :show-after="400">
          <button type="button" class="bar-icon-btn" @click="markUnread" :aria-label="$t('markAsUnread')">
            <Icon icon="fluent:mail-unread-20-regular" width="18" height="18"/>
          </button>
        </el-tooltip>

        <el-tooltip v-if="canArchiveMail" :content="email.archived ? $t('unarchive') : $t('archive')" placement="bottom" :show-after="400">
          <button type="button" class="bar-icon-btn" @click="toggleArchive" :aria-label="email.archived ? $t('unarchive') : $t('archive')">
            <Icon :icon="email.archived ? 'mdi:archive-arrow-up-outline' : 'mdi:archive-arrow-down-outline'" width="18" height="18"/>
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

        <el-tooltip :content="$t('print')" placement="bottom" :show-after="400">
          <button type="button" class="bar-icon-btn" @click="printEmail" :aria-label="$t('print')">
            <Icon icon="mdi:printer-outline" width="17" height="17"/>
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

        <div class="content-labels" v-if="email.labels?.length || email.folder">
          <span class="content-folder" v-if="email.folder">
            <Icon icon="mdi:folder-outline" width="12" height="12" />
            {{ email.folder.name }}
          </span>
          <span class="content-label" v-for="item in email.labels" :key="item.labelId">
            <span class="label-dot" :style="{ background: item.color || 'var(--el-color-primary)' }"></span>
            {{ item.name }}
          </span>
        </div>

        <div class="thread-list" v-if="isThread">
          <div
            v-for="msg in threadMessages"
            :key="msg.emailId"
            class="thread-card"
            :class="{ 'is-open': msg.expanded }"
          >
            <div class="thread-head" @click="toggleThreadMessage(msg)">
              <div class="thread-avatar" :style="threadAvatarStyle(msg)">{{ threadInitial(msg) }}</div>
              <div class="thread-meta">
                <div class="thread-name">
                  <span class="name">{{ msg.name || msg.sendEmail }}</span>
                  <span class="addr" v-if="msg.sendEmail">&lt;{{ msg.sendEmail }}&gt;</span>
                  <span class="unread-dot" v-if="msg.unread === EmailUnreadEnum.UNREAD"></span>
                </div>
                <div class="thread-summary" v-if="!msg.expanded">{{ msg.listText }}</div>
                <div class="thread-summary" v-else>
                  {{ $t('recipient') }}: {{ msg.detail ? formateReceive(msg.detail.recipient) : formateReceive(msg.recipient) }}
                </div>
              </div>
              <div class="thread-time">{{ formatDetailDate(msg.createTime) }}</div>
              <Icon
                class="thread-arrow"
                :icon="msg.expanded ? 'mdi:chevron-up' : 'mdi:chevron-down'"
                width="18"
                height="18"
              />
            </div>

            <div class="thread-body" v-if="msg.expanded">
              <div class="thread-loading" v-if="msg.loading">
                <span class="thread-spinner"></span>
              </div>
              <template v-else>
                <ShadowHtml
                  class="shadow-html"
                  :html="formatImage(msg.detail?.content || '')"
                  v-if="msg.detail?.content"
                />
                <pre v-else class="email-text">{{ msg.detail?.text || msg.listText }}</pre>

                <div class="att" v-if="msg.detail?.attList?.length > 0">
                  <div class="att-title">
                    <span class="att-heading">{{ $t('attachments') }}</span>
                    <span class="att-count">{{ $t('attCount', { total: msg.detail.attList.length }) }}</span>
                  </div>
                  <div class="att-box">
                    <div class="att-item" v-for="att in msg.detail.attList" :key="att.attId">
                      <div class="att-icon" @click="openAttachment(att)">
                        <Icon v-bind="getIconByName(att.filename)" />
                      </div>
                      <div class="att-meta" @click="openAttachment(att)">
                        <div class="att-name" :title="att.filename">{{ att.filename }}</div>
                        <div class="att-size">{{ formatBytes(att.size) }}</div>
                      </div>
                      <div class="opt-icon">
                        <el-tooltip v-if="isImage(att.filename)" :content="$t('preview')" placement="top" :show-after="350">
                          <button type="button" class="att-opt-btn" @click="showImage(att.key)">
                            <Icon icon="hugeicons:view" width="18" height="18" />
                          </button>
                        </el-tooltip>
                        <el-tooltip v-else-if="canPreviewAtt(att.filename)" :content="$t('preview')" placement="top" :show-after="350">
                          <button type="button" class="att-opt-btn" @click="previewAttachment(att)" :aria-label="$t('preview')">
                            <Icon icon="mdi:file-eye-outline" width="18" height="18" />
                          </button>
                        </el-tooltip>
                        <a class="att-opt-btn" :href="cvtR2Url(att.key)" download>
                          <Icon icon="system-uicons:push-down" width="18" height="18"/>
                        </a>
                      </div>
                    </div>
                  </div>
                </div>
              </template>
            </div>
          </div>
        </div>

        <div class="content" v-else>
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

            <!-- 代收邮件：标注来源与真实 Reply-To，避免用户以为是从代收地址发出的 -->
            <div class="forward-origin" v-if="forwardSource">
              <Icon icon="mdi:email-sync-outline" width="14" height="14" />
              <span class="origin-text">
                {{ $t('forwardedFrom', { provider: forwardProviderLabel, email: forwardOriginEmail }) }}
              </span>
              <span class="origin-reply-to" v-if="email.replyTo">
                {{ $t('forwardReplyTo', { email: email.replyTo }) }}
              </span>
            </div>

            <el-alert v-if="email.status === 3" :closable="false" :title="toMessage(email.message)" class="email-msg" type="error" show-icon />
            <el-alert v-if="email.status === 4" :closable="false" :title="$t('complained')" class="email-msg" type="warning" show-icon />
            <el-alert v-if="email.status === 5" :closable="false" :title="$t('delayed')" class="email-msg" type="warning" show-icon />
          </div>

          <AiEmailBar :email="email" :thread-mode="isThread" />

          <div class="body-tools" v-if="aiStore.enabled && (email.content || email.text)">
            <button type="button" class="body-tool-btn" :disabled="translatingBody" @click="toggleBodyTranslation">
              <Icon :icon="showTranslatedBody ? 'mdi:translate-off' : 'mdi:translate'" width="14" height="14" />
              <span>{{ translatingBody ? $t('aiTranslating') : showTranslatedBody ? $t('aiShowOriginal') : $t('aiTranslateBody') }}</span>
            </button>
            <span v-if="translateBodyError" class="body-tool-error">{{ translateBodyError }}</span>
          </div>

          <div class="body-surface" :class="[!email.attList?.length ? 'bottom-distance' : '', bodyHtml ? 'is-html' : 'is-text']">
            <el-scrollbar class="htm-scrollbar">
              <ShadowHtml class="shadow-html" :html="formatImage(bodyHtml)" v-if="bodyHtml" />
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
                <div class="att-icon" @click="openAttachment(att)">
                  <Icon v-bind="getIconByName(att.filename)" />
                </div>
                <div class="att-meta" @click="openAttachment(att)">
                  <div class="att-name" :title="att.filename">{{ att.filename }}</div>
                  <div class="att-size">{{ formatBytes(att.size) }}</div>
                </div>
                <div class="opt-icon">
                  <el-tooltip v-if="isImage(att.filename)" :content="$t('preview')" placement="top" :show-after="350">
                    <button type="button" class="att-opt-btn" @click="showImage(att.key)">
                      <Icon icon="hugeicons:view" width="18" height="18" />
                    </button>
                  </el-tooltip>
                  <el-tooltip v-else-if="canPreviewAtt(att.filename)" :content="$t('preview')" placement="top" :show-after="350">
                    <button type="button" class="att-opt-btn" @click="previewAttachment(att)" :aria-label="$t('preview')">
                      <Icon icon="mdi:file-eye-outline" width="18" height="18" />
                    </button>
                  </el-tooltip>
                  <a class="att-opt-btn" :href="cvtR2Url(att.key)" download>
                    <Icon icon="system-uicons:push-down" width="18" height="18"/>
                  </a>
                </div>
              </div>
            </div>
          </div>

          <AiSmartReplies :email="email" @use="replyWithText" />
        </div>
      </div>
    </el-scrollbar>

    <el-image-viewer
      v-if="showPreview"
      :url-list="srcList"
      show-progress
      @close="showPreview = false"
    />

    <el-dialog
      v-model="attPreviewShow"
      :title="attPreviewTitle"
      width="80%"
      top="6vh"
      destroy-on-close
      @closed="closeAttPreview"
    >
      <div class="att-preview" v-loading="attPreviewLoading">
        <iframe
          v-if="attPreviewMode === 'pdf' && attPreviewUrl"
          :src="attPreviewUrl"
          class="pdf-frame"
          title="pdf preview"
        ></iframe>
        <pre v-else-if="attPreviewMode === 'text'" class="text-frame">{{ attPreviewText }}</pre>
      </div>
    </el-dialog>
  </div>
</template>

<script setup>
import ShadowHtml from '@/components/shadow-html/index.vue'
import AiEmailBar from '@/components/ai/AiEmailBar.vue'
import AiSmartReplies from '@/components/ai/AiSmartReplies.vue'
import { computed, reactive, ref, watch, onMounted, onUnmounted, nextTick } from "vue";
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { emailDelete, emailRaw, emailRead, emailTrashDelete, emailTrashRestore, emailThread, emailArchive, emailDetail, emailAttPreview } from "@/request/email.js";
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
import { sanitizeEmailHtml } from "@/utils/email-html.js";
import { aiTranslateBody } from "@/request/ai.js";
import { useAiStore } from "@/store/ai.js";
import { useForwardSourceStore } from "@/store/forward-source.js";
import { providerMeta } from "@/enums/forward-source-enum.js";

const { t } = useI18n()
const uiStore = useUiStore();
const settingStore = useSettingStore();
const accountStore = useAccountStore();
const emailStore = useEmailStore();
const router = useRouter()
const route = useRoute()
const sendNameRef = ref(null)
const senderWrapped = ref(false)
let senderResizeObserver = null

const showPreview = ref(false)
const srcList = reactive([])

const attPreviewShow = ref(false)
const attPreviewLoading = ref(false)
const attPreviewMode = ref('text')
const attPreviewUrl = ref('')
const attPreviewText = ref('')
const attPreviewTitle = ref('')
const PREVIEW_MAX_BYTES = 2 * 1024 * 1024
const TEXT_EXT = ['txt', 'log', 'md', 'csv', 'json', 'yml', 'yaml', 'ini', 'conf', 'xml']

const threadMessages = ref([])
const threadLoading = ref(false)
const isThread = computed(() => threadMessages.value.length > 1)
const currentMailbox = computed(() => String(route.params.mailbox || ''))
const canArchiveMail = computed(() =>
  !isDeletedMailbox.value && ['inbox', 'archive', 'label', 'starred'].includes(currentMailbox.value)
)
const activeMessage = computed(() => {
  const open = threadMessages.value.find(item => item.expanded)
  return open?.detail || email.value
})

const email = computed(() => emailStore.contentData.email || {
  emailId: 0,
  attList: [],
  content: '',
  text: '',
  recipient: '[]',
})

// 这封邮件是否来自转发代收通道，用于展示来源提示与切换回复身份。
const forwardSourceStore = useForwardSourceStore()
// 管理员在「全部邮件」里查看时来源不在自己的 store 里，退回列表接口带回的来源字段。
const forwardSource = computed(() => {
  const owned = forwardSourceStore.sourceOf(email.value.accountId)
  if (owned) return owned
  if (!email.value.forwardSourceEmail) return null
  return {
    provider: email.value.forwardSourceProvider || 'custom',
    sourceEmail: email.value.forwardSourceEmail,
    receiveEmail: '',
    color: email.value.forwardSourceColor || ''
  }
})
const forwardProviderLabel = computed(() => {
  const meta = providerMeta(forwardSource.value?.provider)
  return meta?.labelKey ? t(meta.labelKey) : (meta?.label || '')
})
const forwardOriginEmail = computed(() => (
  forwardSource.value?.sourceEmail || forwardSource.value?.receiveEmail || ''
))

// 正文内联翻译：译文直接替换正文渲染，可一键切回原文。
const aiStore = useAiStore()
const translatedBodyHtml = ref('')
const translatingBody = ref(false)
const showTranslatedBody = ref(false)
const translateBodyError = ref('')

const bodyHtml = computed(() => (
  showTranslatedBody.value && translatedBodyHtml.value
    ? translatedBodyHtml.value
    : (email.value.content || '')
))

function resetBodyTranslation() {
  translatedBodyHtml.value = ''
  translatingBody.value = false
  showTranslatedBody.value = false
  translateBodyError.value = ''
}

async function toggleBodyTranslation() {
  if (showTranslatedBody.value) {
    showTranslatedBody.value = false
    return
  }
  if (translatedBodyHtml.value) {
    showTranslatedBody.value = true
    return
  }
  if (translatingBody.value || !email.value.emailId) return

  translatingBody.value = true
  translateBodyError.value = ''
  try {
    const data = await aiTranslateBody({ emailId: email.value.emailId })
    if (!data?.html || !data.translated) {
      translateBodyError.value = t('aiTranslateEmpty')
      return
    }
    translatedBodyHtml.value = data.html
    showTranslatedBody.value = true
  } catch (error) {
    translateBodyError.value = error?.message || t('aiUnavailable')
  } finally {
    translatingBody.value = false
  }
}

watch(() => email.value?.emailId, () => resetBodyTranslation())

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

  readRequesting = true
  const emailId = current.emailId
  current.unread = EmailUnreadEnum.READ
  if (emailStore.detailMap[emailId]) {
    emailStore.detailMap[emailId].unread = EmailUnreadEnum.READ
  }
  emailStore.markListRead(emailId)
  // 先本地递减：标题/角标立即变化，不必等正文和未读数接口返回。
  emailStore.adjustUnread(current.accountId, -1)
  emailRead([emailId])
    .catch(e => {
      console.error(e)
      // 写入失败：回滚乐观扣减并把邮件恢复为未读，避免标题数字比真实未读数少一封。
      emailStore.adjustUnread(current.accountId, 1)
      current.unread = EmailUnreadEnum.UNREAD
      if (emailStore.detailMap[emailId]) {
        emailStore.detailMap[emailId].unread = EmailUnreadEnum.UNREAD
      }
      emailStore.markListUnread(emailId)
    })
    .finally(() => {
      readRequesting = false
      // 已读写入完成后再拉角标：以服务端结果校准本地乐观值。
      emailStore.refreshUnread(0)
      // 请求期间切换到另一封未读邮件时，那次标记会被 readRequesting 挡掉，这里补一次。
      tryMarkRead()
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

watch(
  () => [email.value?.threadKey, email.value?.emailId],
  () => {
    void loadThread()
  },
  { immediate: true }
)

// 详情是异步补拉的：列表完整数据晚到时，把当前这封的正文补进会话卡片。
watch(
  () => [email.value?.content, email.value?.text],
  () => {
    const current = threadMessages.value.find(item => Number(item.emailId) === Number(email.value?.emailId))
    if (current && !current.detail && (email.value?.content || email.value?.text)) {
      current.detail = email.value
    }
  }
)

// 会话：拉取同 threadKey 的消息，默认展开当前这封。
async function loadThread() {
  threadMessages.value = []
  const key = email.value?.threadKey
  if (!key || isDeletedMailbox.value) {
    return
  }

  threadLoading.value = true
  try {
    const list = await emailThread(key)
    if (!Array.isArray(list) || list.length <= 1) {
      return
    }

    const activeId = Number(email.value?.emailId) || 0
    const activeDetail = emailStore.detailMap[activeId]
      || (email.value?.content || email.value?.text ? email.value : null)

    threadMessages.value = list.map(item => ({
      ...item,
      detail: Number(item.emailId) === activeId ? activeDetail : null,
      expanded: Number(item.emailId) === activeId,
      loading: false
    }))

    const hasOpen = threadMessages.value.some(item => item.expanded)
    if (!hasOpen && threadMessages.value.length > 0) {
      const last = threadMessages.value[threadMessages.value.length - 1]
      last.expanded = true
    }
  } catch (e) {
    console.error(e)
  } finally {
    threadLoading.value = false
  }
}

async function toggleThreadMessage(message) {
  if (message.expanded) {
    message.expanded = false
    return
  }

  threadMessages.value.forEach(item => {
    if (item !== message) {
      item.expanded = false
    }
  })
  message.expanded = true
  await ensureMessageDetail(message)
  if (message.unread === EmailUnreadEnum.UNREAD) {
    message.unread = EmailUnreadEnum.READ
    emailStore.markListRead(message.emailId)
    emailRead([message.emailId])
      .catch(e => {
        console.error(e)
        // 会话内单封已读写失败：恢复未读，角标随后由服务端校准。
        message.unread = EmailUnreadEnum.UNREAD
        emailStore.markListUnread(message.emailId)
      })
      .finally(() => emailStore.refreshUnread(0))
  }
}

async function ensureMessageDetail(message) {
  if (message.detail || message.loading) {
    return message.detail
  }

  message.loading = true
  try {
    const detail = await emailDetail(message.emailId)
    if (detail?.content) {
      detail.content = sanitizeEmailHtml(detail.content)
    }
    message.detail = detail
    if (detail) {
      emailStore.detailMap[detail.emailId] = detail
    }
    return detail
  } catch (e) {
    console.error(e)
    return null
  } finally {
    message.loading = false
  }
}

function threadInitial(message) {
  const source = String(message?.name || message?.sendEmail || '?').trim()
  return source[0]?.toUpperCase() || '?'
}

function threadAvatarStyle(message) {
  const key = String(message?.sendEmail || message?.name || '')
  let hash = 0
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0
  }
  const palette = avatarPalettes[hash % avatarPalettes.length]
  return { background: palette.bg, color: palette.fg }
}

function markUnread() {
  const current = email.value
  if (!current?.emailId) return
  emailRead([current.emailId], 0).then(() => {
    current.unread = EmailUnreadEnum.UNREAD
    if (emailStore.detailMap[current.emailId]) {
      emailStore.detailMap[current.emailId].unread = EmailUnreadEnum.UNREAD
    }
    emailStore.markListUnread(current.emailId)
    emailStore.adjustUnread(current.accountId, 1)
    emailStore.refreshUnread(0)
    ElMessage({ message: t('markAsUnreadSuccess'), type: 'success', plain: true })
    router.back()
  }).catch(e => console.error(e))
}

function toggleArchive() {
  const current = email.value
  if (!current?.emailId) return
  const archived = current.archived ? 0 : 1
  const payload = current.threadKey
    ? { threadKeys: [current.threadKey] }
    : { emailIds: [current.emailId] }

  emailArchive({ ...payload, archived }).then(() => {
    ElMessage({
      message: archived ? t('archiveSuccess') : t('unarchiveSuccess'),
      type: 'success',
      plain: true
    })
    emailStore.emailScroll?.refreshList?.()
    emailStore.refreshUnread(0)
    router.back()
  }).catch(e => console.error(e))
}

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
  uiStore.writerRef.openReply(activeMessage.value)
}

// 快捷回复芯片：带预填内容打开回复窗口。
function replyWithText(text) {
  if (!text) return
  uiStore.writerRef.openReply(activeMessage.value, text)
}

function openForward() {
  uiStore.writerRef.openForward(activeMessage.value)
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

function isPdfAtt(filename) {
  return Boolean(filename) && getExtName(filename) === 'pdf'
}

function canPreviewAtt(filename) {
  if (!filename) return false
  return isPdfAtt(filename) || TEXT_EXT.includes(getExtName(filename))
}

function openAttachment(att) {
  if (isImage(att?.filename)) {
    showImage(att.key)
    return
  }
  if (canPreviewAtt(att?.filename)) {
    void previewAttachment(att)
  }
}

async function previewAttachment(att) {
  if (!att?.attId) return
  if (Number(att.size || 0) > PREVIEW_MAX_BYTES) {
    ElMessage({ message: t('previewTooLarge'), type: 'warning', plain: true })
    return
  }

  attPreviewTitle.value = att.filename || ''
  attPreviewMode.value = isPdfAtt(att.filename) ? 'pdf' : 'text'
  attPreviewText.value = ''
  attPreviewUrl.value = ''
  attPreviewShow.value = true
  attPreviewLoading.value = true

  try {
    const blob = await emailAttPreview(att.attId)
    const type = String(blob?.type || '')
    if (type.includes('application/json')) {
      const text = await blob.text()
      throw new Error(JSON.parse(text)?.message || t('previewFail'))
    }

    if (attPreviewMode.value === 'pdf') {
      attPreviewUrl.value = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }))
    } else {
      attPreviewText.value = await decodeTextBlob(blob)
    }
  } catch (e) {
    console.error(e)
    attPreviewShow.value = false
    ElMessage({ message: e?.message || t('previewFail'), type: 'error', plain: true })
  } finally {
    attPreviewLoading.value = false
  }
}

// 邮件里的文本附件常见 UTF-8 与 GB18030 两种编码，先严格按 UTF-8 解，失败再回退。
async function decodeTextBlob(blob) {
  const buffer = await blob.arrayBuffer()
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer)
  } catch (e) {
    try {
      return new TextDecoder('gb18030').decode(buffer)
    } catch (e2) {
      return new TextDecoder('utf-8').decode(buffer)
    }
  }
}

function closeAttPreview() {
  if (attPreviewUrl.value) {
    URL.revokeObjectURL(attPreviewUrl.value)
  }
  attPreviewUrl.value = ''
  attPreviewText.value = ''
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

// 打印：把正文写进同源隐藏 iframe 再调用系统打印，避免新窗口被拦截。
function printEmail() {
  const current = activeMessage.value || email.value
  if (!current?.emailId) {
    return
  }

  const subject = current.subject || t('noSubject')
  const body = formatImage(current.content || '')
    || `<pre style="white-space:pre-wrap;word-break:break-word">${escapeHtml(current.text || '')}</pre>`

  const frame = document.createElement('iframe')
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;opacity:0'
  document.body.appendChild(frame)

  const doc = frame.contentDocument
  if (!doc) {
    frame.remove()
    return
  }

  doc.open()
  doc.write(`<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(subject)}</title>
<style>
  body { font-family: -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif; color: #111; margin: 24px; line-height: 1.6; }
  h1 { font-size: 18px; margin: 0 0 12px; word-break: break-word; }
  .meta { font-size: 12px; color: #555; border-bottom: 1px solid #ddd; padding-bottom: 8px; margin-bottom: 16px; }
  .meta div { margin: 2px 0; }
  img { max-width: 100%; height: auto; }
  blockquote { border-left: 2px solid #ddd; margin: 0; padding-left: 12px; color: #444; }
  pre { white-space: pre-wrap; word-break: break-word; }
</style></head><body>
<h1>${escapeHtml(subject)}</h1>
<div class="meta">
  <div>${escapeHtml(current.name || '')} &lt;${escapeHtml(current.sendEmail || '')}&gt;</div>
  <div>${escapeHtml(formateReceive(current.recipient))}</div>
  <div>${escapeHtml(formatDetailDate(current.createTime))}</div>
</div>
<div class="body">${body}</div>
</body></html>`)
  doc.close()

  window.setTimeout(() => {
    try {
      frame.contentWindow?.focus()
      frame.contentWindow?.print()
    } catch (e) {
      console.error(e)
    }
    window.setTimeout(() => frame.remove(), 2000)
  }, 300)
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
    emailStore.refreshUnread(0)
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
        emailStore.refreshUnread(0)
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
        emailStore.refreshUnread(0)
      })
    } else {
      allEmailDelete(email.value.emailId).then(() => {
        ElMessage({
          message: t('delSuccessMsg'),
          type: 'success',
          plain: true,
        })
        emailStore.deleteIds = [email.value.emailId]
        emailStore.refreshUnread(0)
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

  .content-labels {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    margin: -8px 0 16px;

    .content-folder,
    .content-label {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 7px;
      border-radius: 6px;
      font-size: 11.5px;
      color: var(--secondary-text-color);
      background: var(--base-fill);
    }

    .content-folder {
      color: var(--el-color-warning);
    }

    .label-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
    }
  }

  .thread-list {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .thread-card {
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 12px;
    background: var(--surface-subtle);
    overflow: hidden;
    transition: border-color 0.15s ease;

    &.is-open {
      border-color: var(--light-border);
      background: var(--el-bg-color);
    }
  }

  .thread-head {
    display: flex;
    align-items: center;
    gap: 11px;
    padding: 12px 14px;
    cursor: pointer;

    &:hover {
      background: var(--base-fill);
    }
  }

  .thread-avatar {
    width: 34px;
    height: 34px;
    border-radius: 10px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 14px;
    font-weight: 700;
    flex-shrink: 0;
  }

  .thread-meta {
    flex: 1;
    min-width: 0;
  }

  .thread-name {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    font-size: 13.5px;

    .name {
      font-weight: 600;
      color: var(--el-text-color-primary);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .addr {
      color: var(--secondary-text-color);
      font-size: 12px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .unread-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: var(--el-color-primary);
      flex-shrink: 0;
    }
  }

  .thread-summary {
    margin-top: 3px;
    font-size: 12.5px;
    color: var(--secondary-text-color);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .thread-time {
    font-size: 12px;
    color: var(--secondary-text-color);
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }

  .thread-arrow {
    color: var(--secondary-text-color);
    flex-shrink: 0;
  }

  .thread-body {
    padding: 4px 16px 18px;
    border-top: 1px solid var(--el-border-color-lighter);

    .shadow-html {
      margin-top: 12px;
    }
  }

  .thread-loading {
    padding: 16px 0;
    font-size: 13px;
    color: var(--secondary-text-color);
  }

  .thread-spinner {
    display: inline-block;
    width: 18px;
    height: 18px;
    border-radius: 50%;
    border: 2px solid var(--el-border-color-lighter);
    border-top-color: var(--el-color-primary);
    animation: thread-spin 0.8s linear infinite;
  }

  @keyframes thread-spin {
    to {
      transform: rotate(360deg);
    }
  }

  .att-preview {
    height: 72vh;
    min-height: 320px;
    border-radius: 10px;
    overflow: hidden;
    background: var(--surface-subtle);

    .pdf-frame {
      width: 100%;
      height: 100%;
      border: 0;
      display: block;
    }

    .text-frame {
      margin: 0;
      padding: 16px;
      height: 100%;
      box-sizing: border-box;
      overflow: auto;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 13px;
      line-height: 1.6;
      white-space: pre-wrap;
      word-break: break-word;
      color: var(--el-text-color-primary);
    }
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

    /* 代收来源提示：浅色一行，不抢发件人信息的主视觉 */
    .forward-origin {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px;
      margin-top: 10px;
      padding: 6px 10px;
      border-radius: 8px;
      background: var(--base-fill);
      font-size: 12px;
      color: var(--secondary-text-color);

      .origin-text {
        color: var(--el-text-color-regular);
      }

      .origin-reply-to {
        padding-left: 8px;
        border-left: 1px solid var(--light-border-color);
        word-break: break-all;
      }
    }
  }

  .body-tools {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0 0 8px;

    .body-tool-error {
      font-size: 12px;
      color: var(--el-color-danger);
    }
  }

  .body-tool-btn {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 26px;
    padding: 0 10px;
    border-radius: 7px;
    border: 1px solid var(--light-border-color);
    background: transparent;
    color: var(--el-text-color-secondary);
    font-size: 12.5px;
    cursor: pointer;
    transition: color 150ms ease, border-color 150ms ease;

    &:hover:not(:disabled) {
      border-color: var(--el-color-primary);
      color: var(--el-color-primary);
    }

    &:disabled {
      opacity: 0.6;
      cursor: not-allowed;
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
