<template>
  <section v-if="aiStore.enabled" class="ai-bar">
    <div class="ai-actions">
      <button type="button" class="ai-btn ai-primary" :disabled="summaryLoading" @click="runSummary(false)">
        <Icon icon="mdi:creation" width="15" height="15" />
        <span>{{ summaryText ? $t('aiRegenerate') : $t('aiSummary') }}</span>
      </button>
      <button type="button" class="ai-btn" :disabled="translating" @click="runTranslate(false)">
        <Icon icon="mdi:translate" width="15" height="15" />
        <span>{{ $t('aiTranslate') }}</span>
      </button>
      <span v-if="aiStore.activeLimit > 0" class="ai-quota">
        {{ $t('aiTodayUsage', { used: aiStore.activeUsed, limit: aiStore.activeLimit }) }}
      </span>
      <button v-if="meta?.otpCode" type="button" class="ai-chip" @click="copyCode">
        {{ $t('aiCode') }} {{ meta.otpCode }}
      </button>
      <button v-if="meta?.magicLink" type="button" class="ai-chip" @click="openMagicLink">
        {{ $t('aiOpenLink') }} · {{ linkHost }}
      </button>
      <button type="button" class="ai-chip" :disabled="calendarLoading" @click="downloadCalendar">
        <Icon icon="mdi:calendar-plus" width="13" height="13" />
        {{ $t('aiAddCalendar') }}
      </button>
      <span class="ai-spacer"></span>
      <button v-if="summaryText || translationPairs.length" type="button" class="ai-btn ai-ghost" @click="reset">
        {{ $t('aiCollapse') }}
      </button>
    </div>

    <el-alert
      v-if="risk !== 'safe'"
      class="ai-risk"
      :type="risk === 'danger' ? 'error' : 'warning'"
      :closable="false"
      show-icon
    >
      <template #title>
        {{ risk === 'danger' ? $t('aiRiskDanger') : $t('aiRiskCaution') }}
        <span v-if="meta?.phishingReason"> · {{ meta.phishingReason }}</span>
      </template>
    </el-alert>

    <div class="ai-ask">
      <el-input
        v-model="askQuestion"
        size="small"
        :placeholder="$t('aiAskPlaceholder')"
        @keyup.enter="runAsk"
      />
      <button type="button" class="ai-btn" :disabled="askLoading || !askQuestion.trim()" @click="runAsk">
        {{ askLoading ? $t('aiThinking') : $t('aiAsk') }}
      </button>
    </div>

    <div v-if="askText || askLoading || askError" class="ai-card">
      <div class="ai-card-title">
        <span>{{ $t('aiAnswer') }}</span>
        <span v-if="askQuestion" class="ai-badge">{{ askQuestion }}</span>
      </div>
      <p v-if="askText" class="ai-text">{{ askText }}<span v-if="askLoading" class="ai-cursor"></span></p>
      <div v-if="askLoading && !askText" class="ai-skeleton"><span></span><span></span><span></span></div>
      <p v-if="askError" class="ai-error">{{ askError }}</p>
    </div>

    <div v-if="summaryText || summaryLoading || summaryError" class="ai-card">
      <div class="ai-card-title">
        <span>{{ $t('aiSummary') }}</span>
        <span v-if="summaryCached" class="ai-badge">{{ $t('aiCached') }}</span>
      </div>
      <p v-if="summaryText" class="ai-text">{{ summaryText }}<span v-if="summaryLoading" class="ai-cursor"></span></p>
      <div v-if="summaryLoading" class="ai-skeleton"><span></span><span></span><span></span></div>
      <p v-if="summaryError" class="ai-error">{{ summaryError }}</p>
    </div>

    <div v-if="translationPairs.length || translating || translationError" class="ai-card">
      <div class="ai-card-title">
        <span>{{ $t('aiTranslate') }}</span>
        <span v-if="translationCached" class="ai-badge">{{ $t('aiCached') }}</span>
      </div>
      <div v-if="translating && !translationPairs.length" class="ai-skeleton"><span></span><span></span><span></span></div>
      <div class="ai-pairs">
        <div v-for="(pair, index) in translationPairs" :key="index" class="ai-pair">
          <p class="ai-source">{{ pair.source }}</p>
          <p class="ai-target">{{ pair.text }}</p>
        </div>
      </div>
      <p v-if="translationError" class="ai-error">{{ translationError }}</p>
    </div>
  </section>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Icon } from '@iconify/vue'
import { useAiStore } from '@/store/ai.js'
import { aiStream, aiCalendarBlob } from '@/request/ai-stream.js'

const props = defineProps({
  email: { type: Object, default: () => ({}) },
  threadMode: { type: Boolean, default: false }
})

const { t, locale } = useI18n()
const aiStore = useAiStore()

const summaryText = ref('')
const summaryLoading = ref(false)
const summaryCached = ref(false)
const summaryError = ref('')
const translationPairs = ref([])
const translating = ref(false)
const translationCached = ref(false)
const translationError = ref('')

const askQuestion = ref('')
const askText = ref('')
const askLoading = ref(false)
const askError = ref('')
const calendarLoading = ref(false)

let summaryController = null
let translateController = null
let askController = null

const emailId = computed(() => Number(props.email?.emailId || 0))
const meta = computed(() => aiStore.metaOf(emailId.value) || props.email?.ai || null)
const risk = computed(() => meta.value?.phishingRisk || 'safe')
const linkHost = computed(() => {
  try {
    return new URL(meta.value?.magicLink || '').hostname
  } catch {
    return ''
  }
})
const targetLang = computed(() => (String(locale.value).startsWith('zh') ? 'zh-CN' : 'en'))

function reset() {
  abortAll()
  summaryText.value = ''
  summaryCached.value = false
  summaryError.value = ''
  translationPairs.value = []
  translationCached.value = false
  translationError.value = ''
  askText.value = ''
  askError.value = ''
}

function abortAll() {
  summaryController?.abort()
  translateController?.abort()
  askController?.abort()
  summaryController = null
  translateController = null
  askController = null
  summaryLoading.value = false
  translating.value = false
  askLoading.value = false
}

function errorText(error) {
  const message = String(error?.message || '')
  if (error?.code === 429) {
    return message || t('aiQuotaLimit')
  }
  return message || t('aiUnavailable')
}

async function runSummary(force = false) {
  if (!emailId.value || summaryLoading.value) return
  summaryController?.abort()
  summaryController = new AbortController()
  summaryText.value = ''
  summaryCached.value = false
  summaryError.value = ''
  summaryLoading.value = true

  await aiStream('/ai/summarize', { emailId: emailId.value, threadMode: props.threadMode, force }, {
    signal: summaryController.signal,
    onDelta: text => { summaryText.value += text },
    onDone: data => {
      summaryLoading.value = false
      summaryCached.value = Boolean(data?.cached)
      if (data?.summary) summaryText.value = data.summary
      aiStore.load([emailId.value])
    },
    onError: error => {
      summaryLoading.value = false
      summaryError.value = errorText(error)
    }
  })
}

async function runTranslate(force = false) {
  if (!emailId.value || translating.value) return
  translateController?.abort()
  translateController = new AbortController()
  translationPairs.value = []
  translationCached.value = false
  translationError.value = ''
  translating.value = true

  await aiStream('/ai/translate', { emailId: emailId.value, targetLang: targetLang.value, force }, {
    signal: translateController.signal,
    onParagraph: data => {
      translationPairs.value[data.index] = { source: data.source || '', text: data.text || '' }
    },
    onDone: data => {
      translating.value = false
      translationCached.value = Boolean(data?.cached)
      if (Array.isArray(data?.items) && data.items.length) {
        translationPairs.value = data.items
      }
    },
    onError: error => {
      translating.value = false
      translationError.value = errorText(error)
    }
  })
}

async function runAsk() {
  const question = askQuestion.value.trim()
  if (!question || askLoading.value || !emailId.value) return
  askController?.abort()
  askController = new AbortController()
  askText.value = ''
  askError.value = ''
  askLoading.value = true

  await aiStream('/ai/ask', { emailId: emailId.value, question }, {
    signal: askController.signal,
    onDelta: text => { askText.value += text },
    onDone: () => { askLoading.value = false },
    onError: error => {
      askLoading.value = false
      askError.value = errorText(error)
    }
  })
}

async function downloadCalendar() {
  if (calendarLoading.value || !emailId.value) return
  calendarLoading.value = true
  try {
    const blob = await aiCalendarBlob(emailId.value)
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'event.ics'
    link.click()
    URL.revokeObjectURL(url)
  } catch (error) {
    ElMessage({ message: error?.message || t('aiNoEvent'), type: 'warning', plain: true })
  } finally {
    calendarLoading.value = false
  }
}

async function copyCode() {
  try {
    await navigator.clipboard.writeText(meta.value?.otpCode || '')
    ElMessage({ message: t('copySuccessMsg'), type: 'success', plain: true })
  } catch (error) {
    console.error(error)
  }
}

async function openMagicLink() {
  const url = meta.value?.magicLink || ''
  if (!url.startsWith('https://')) return
  try {
    await ElMessageBox.confirm(
      t('aiLinkConfirm', { host: linkHost.value, url }),
      t('aiOpenLink'),
      { confirmButtonText: t('confirm'), cancelButtonText: t('cancel'), type: 'warning' }
    )
    window.open(url, '_blank', 'noopener,noreferrer')
  } catch {
    // 用户取消
  }
}

watch(emailId, () => {
  reset()
  if (emailId.value) {
    aiStore.load([emailId.value])
  }
}, { immediate: true })

onBeforeUnmount(abortAll)
</script>

<style scoped lang="scss">
.ai-bar {
  margin: 0 0 12px;
  padding: 10px 12px;
  border: 1px solid var(--light-border-color);
  border-radius: 10px;
  background: var(--el-bg-color);
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.ai-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: nowrap;
  overflow-x: auto;
  scrollbar-width: none;

  &::-webkit-scrollbar {
    display: none;
  }

  > * {
    flex: 0 0 auto;
  }

  .ai-spacer {
    flex: 1 1 auto;
  }
}

.ai-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 28px;
  padding: 0 10px;
  border-radius: 7px;
  border: 1px solid var(--light-border-color);
  background: transparent;
  color: var(--el-text-color-primary);
  font-size: 12.5px;
  cursor: pointer;
  transition: background 150ms ease, border-color 150ms ease;

  &:hover:not(:disabled) {
    border-color: var(--el-color-primary);
    color: var(--el-color-primary);
  }

  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
}

.ai-primary {
  border-color: color-mix(in srgb, var(--el-color-primary) 40%, transparent);
  color: var(--el-color-primary);
  background: color-mix(in srgb, var(--el-color-primary) 8%, transparent);
}

.ai-ghost {
  border-color: transparent;
  color: var(--el-text-color-secondary);
}

.ai-quota {
  font-size: 11.5px;
  color: var(--el-text-color-secondary);
}

.ai-spacer {
  flex: 1;
}

.ai-risk {
  padding: 6px 10px;
}

.ai-ask {
  display: flex;
  gap: 8px;
  align-items: center;

  :deep(.el-input) {
    flex: 1;
  }
}

.ai-chip {
  border: 1px dashed color-mix(in srgb, var(--el-color-primary) 45%, transparent);
  background: color-mix(in srgb, var(--el-color-primary) 7%, transparent);
  color: var(--el-color-primary);
  border-radius: 999px;
  padding: 3px 10px;
  font-size: 12px;
  cursor: pointer;
}

.ai-card {
  border-top: 1px dashed var(--light-border-color);
  padding-top: 8px;
}

.ai-card-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 600;
  color: var(--el-text-color-secondary);
  margin-bottom: 6px;
}

.ai-badge {
  font-weight: 400;
  font-size: 11px;
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--el-fill-color-light);
  color: var(--el-text-color-secondary);
}

.ai-text {
  margin: 0;
  white-space: pre-wrap;
  line-height: 1.7;
  font-size: 13.5px;
  color: var(--el-text-color-primary);
}

.ai-cursor {
  display: inline-block;
  width: 6px;
  height: 14px;
  margin-left: 2px;
  vertical-align: -2px;
  background: var(--el-color-primary);
  animation: ai-blink 1s steps(2, start) infinite;
}

@keyframes ai-blink {
  to {
    visibility: hidden;
  }
}

.ai-pairs {
  display: flex;
  flex-direction: column;
  gap: 10px;
  max-height: 320px;
  overflow: auto;
}

.ai-pair {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
  font-size: 12.5px;
  line-height: 1.6;

  @media (max-width: 767px) {
    grid-template-columns: 1fr;
  }
}

.ai-source {
  margin: 0;
  color: var(--el-text-color-secondary);
}

.ai-target {
  margin: 0;
  color: var(--el-text-color-primary);
}

.ai-error {
  margin: 6px 0 0;
  font-size: 12px;
  color: var(--el-color-danger);
}

.ai-skeleton {
  display: flex;
  gap: 6px;

  span {
    flex: 1;
    height: 8px;
    border-radius: 4px;
    background: linear-gradient(90deg, var(--el-fill-color-light), var(--el-fill-color), var(--el-fill-color-light));
    background-size: 200% 100%;
    animation: ai-shimmer 1.2s infinite;
  }
}

@keyframes ai-shimmer {
  to {
    background-position: -200% 0;
  }
}
</style>
