<template>
  <div class="sms-page">
    <div class="sms-content">
      <h1>{{ $t('otpSmsTitle') }}</h1>
      <section class="sms-panel" aria-labelledby="sms-history-title">
        <header class="history-header">
          <div>
            <h2 id="sms-history-title">{{ $t('otpSmsHistory') }}</h2>
            <p>{{ $t('otpSmsHistoryWindow') }}</p>
          </div>
          <div class="history-actions">
            <el-button type="primary" plain @click="settingsOpen = true">
              {{ $t('otpSmsOpenSettings') }}
            </el-button>
            <el-button :loading="loading" @click="loadHistory(history.page)">
              {{ $t('refresh') }}
            </el-button>
          </div>
        </header>

        <div v-loading="loading" class="history-content">
          <table v-if="history.records.length" class="history-table" role="table">
            <thead role="rowgroup">
              <tr role="row">
                <th v-for="column in columns" :key="column" :class="{ 'result-cell': column === 'otpSmsResult' }" scope="col" role="columnheader">
                  {{ $t(column) }}
                </th>
              </tr>
            </thead>
            <tbody role="rowgroup">
              <tr v-for="item in history.records" :key="item.id" role="row">
                <td role="cell">
                  <span class="mobile-label" aria-hidden="true">{{ $t(columns[0]) }}</span>
                  <time :datetime="new Date(item.created_at * 1000).toISOString()">{{ formatTime(item.created_at) }}</time>
                </td>
                <td role="cell">
                  <span class="mobile-label" aria-hidden="true">{{ $t(columns[1]) }}</span>
                  <span>{{ item.email_id ? item.mailbox || '—' : $t('otpSmsTest') }}</span>
                </td>
                <td role="cell">
                  <span class="mobile-label" aria-hidden="true">{{ $t(columns[2]) }}</span>
                  <div>
                    {{ item.sender ? item.sender.split('@').at(-1) : '—' }}
                    <small v-if="item.sender" class="secondary">{{ item.sender }}</small>
                  </div>
                </td>
                <td role="cell">
                  <span class="mobile-label" aria-hidden="true">{{ $t(columns[3]) }}</span>
                  <span>{{ item.masked_phone }}</span>
                </td>
                <td role="cell" class="result-cell">
                  <span class="mobile-label" aria-hidden="true">{{ $t(columns[4]) }}</span>
                  <div class="result-line">
                    <el-tag :type="result(item).type" effect="light" size="small">{{ $t(result(item).label) }}</el-tag>
                    <small v-if="item.state === 'submitted' && ['unconfirmed', ''].includes(item.delivery_status)" class="result-note">
                      {{ $t('otpSmsDeliveryUnconfirmed') }}
                    </small>
                  </div>
                </td>
                <td role="cell">
                  <span class="mobile-label" aria-hidden="true">{{ $t(columns[5]) }}</span>
                  <el-button link type="primary" size="small" :aria-label="$t('otpSmsViewContent')" @click="openContent(item.id)">
                    {{ $t('otpSmsView') }}
                  </el-button>
                </td>
                <td role="cell">
                  <span class="mobile-label" aria-hidden="true">{{ $t(columns[6]) }}</span>
                  <span>{{ detailLabel(item) }}</span>
                </td>
                <td role="cell">
                  <span class="mobile-label" aria-hidden="true">{{ $t(columns[7]) }}</span>
                  {{ item.email_id ? $t('otpDetection.' + (item.detection_method || 'legacy')) : '—' }}
                </td>
              </tr>
            </tbody>
          </table>
          <el-empty v-else-if="loaded" :image-size="72" :description="$t('otpSmsEmpty')" />
          <el-alert v-else-if="!loading" :title="$t('otpSmsHistoryLoadError')" type="error" :closable="false" show-icon />
        </div>

        <el-pagination
          v-if="history.total > history.pageSize"
          class="history-pages" small background layout="prev, pager, next"
          :current-page="history.page" :page-size="history.pageSize" :total="history.total"
          :pager-count="5" :disabled="loading" @current-change="loadHistory"
        />
      </section>
    </div>
    <el-dialog
      v-model="settingsOpen" :title="$t('otpSmsSettings')"
      width="min(880px, calc(100vw - 28px))" align-center append-to-body
    >
      <div class="settings-content">
        <OtpSmsSettings @test-queued="loadHistory(1)" />
      </div>
    </el-dialog>
    <el-dialog v-model="contentOpen" :title="$t('otpSmsContent')" width="min(480px, calc(100vw - 28px))" append-to-body @close="clearContent">
      <div v-loading="contentLoading" class="sms-preview">
        <p v-if="smsText" class="sms-text">{{ smsText }}</p>
        <p v-else-if="contentError">{{ $t('otpSmsContentError') }}</p>
        <p v-else-if="!contentLoading">{{ $t('otpSmsContentUnavailable') }}</p>
      </div>
    </el-dialog>
  </div>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import OtpSmsSettings from '@/components/otp-sms-settings/index.vue'
import { otpSmsHistory, otpSmsHistoryContent } from '@/request/setting.js'

const { t, te, locale } = useI18n()
const columns = ['otpSmsTime', 'otpSmsSource', 'otpSmsService', 'otpSmsPhone', 'otpSmsResult', 'otpSmsContent', 'otpSmsDetails', 'otpDetection.method']
const history = ref({ records: [], page: 1, total: 0, pageSize: 10 })
const loading = ref(false)
const loaded = ref(false)
const settingsOpen = ref(false)
const contentOpen = ref(false)
const contentLoading = ref(false)
const contentError = ref(false)
const smsText = ref('')
let requestId = 0
let contentRequestId = 0
let refreshTimer

const states = {
  pending: { label: 'otpSmsPending', type: 'info' },
  accepted: { label: 'otpSmsAccepted', type: 'info' },
  submitted: { label: 'otpSmsSubmitted', type: 'info' },
  failed: { label: 'otpSmsFailed', type: 'danger' },
  expired: { label: 'otpSmsExpired', type: 'warning' },
  unknown: { label: 'otpSmsUnknown', type: 'warning' },
  partial: { label: 'otpSmsPartial', type: 'warning' },
  cancelled: { label: 'otpSmsCancelled', type: 'info' },
  delivered: { label: 'otpSmsDelivered', type: 'success' },
  deliveryFailed: { label: 'otpSmsDeliveryFailed', type: 'danger' },
  deliveryPartial: { label: 'otpSmsDeliveryPartial', type: 'warning' },
}
const deliveryResults = { delivered: 'delivered', failed: 'deliveryFailed', partial: 'deliveryPartial' }
const formatTime = seconds => new Date(seconds * 1000).toLocaleString(locale.value)

function result(item) {
  const delivery = item.state === 'submitted' ? deliveryResults[item.delivery_status] : ''
  return states[delivery || item.state] || states.unknown
}

function detailLabel(item) {
  if (item.delivery_code != null) return t('otpSmsCarrierCode', { code: item.delivery_code })
  if (item.delivery_status === 'failed') return t('otpSmsCarrierRejected')
  if (!item.detail) return '—'
  const key = `otpSmsReasons.${item.detail}`
  if (te(key)) return t(key)
  if (te(item.detail)) return t(item.detail)
  const modemError = /^(CMS|CME)_(\d+)$/.exec(item.detail)
  if (modemError) return t('otpSmsModemCode', { type: modemError[1], code: modemError[2] })
  if (item.detail.startsWith('http_')) return `HTTP ${item.detail.slice(5)}`
  return item.detail
}

async function loadHistory(page) {
  const id = ++requestId
  loading.value = true
  try {
    const data = await otpSmsHistory(page)
    if (id === requestId) {
      history.value = data
      loaded.value = true
    }
  } catch {
    // 接口错误由请求层显示。
  } finally {
    if (id === requestId) loading.value = false
  }
}

async function openContent(id) {
  clearContent()
  const request = contentRequestId
  contentLoading.value = true
  contentOpen.value = true
  try {
    const data = await otpSmsHistoryContent(id)
    if (request === contentRequestId) smsText.value = data.text || ''
  } catch {
    if (request === contentRequestId) contentError.value = true
  } finally {
    if (request === contentRequestId) contentLoading.value = false
  }
}

function clearContent() {
  contentRequestId++
  smsText.value = ''
  contentError.value = false
  contentLoading.value = false
}

onMounted(() => {
  loadHistory(1)
  refreshTimer = window.setInterval(() => {
    if (!document.hidden && !loading.value && history.value.records.some(item => ['pending', 'accepted'].includes(item.state))) {
      loadHistory(history.value.page)
    }
  }, 15000)
})

onBeforeUnmount(() => {
  requestId++
  clearContent()
  window.clearInterval(refreshTimer)
})
</script>

<style scoped>
.sms-page { overflow: auto; padding: 28px clamp(12px, 4vw, 40px); }
.sms-content { display: grid; gap: 18px; max-width: 1120px; margin: 0 auto; }
h1, h2, p { margin: 0; }
h1 { font-size: 24px; }
h2 { font-size: 17px; margin-bottom: 12px; }
.sms-panel {
  min-width: 0;
  padding: 18px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 12px;
  background: var(--el-bg-color);
}
.history-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}
.history-header h2 { margin-bottom: 4px; }
.history-header p, .secondary, .result-note, .mobile-label { color: var(--el-text-color-secondary); }
.history-header p { font-size: 13px; }
.history-actions { display: flex; gap: 8px; margin-inline-start: auto; }
.history-actions .el-button + .el-button { margin-left: 0; }
.history-content { min-height: 80px; }
.history-table { width: 100%; border-collapse: collapse; text-align: left; font-size: 13px; }
.history-table th, .history-table td { padding: 11px 8px; vertical-align: top; overflow-wrap: anywhere; }
.history-table th { background: var(--el-fill-color-light); }
.history-table td { border-bottom: 1px solid var(--el-border-color-lighter); }
.secondary { display: block; margin-top: 4px; }
.result-cell { width: 220px; }
.result-line { display: flex; align-items: center; gap: 6px; white-space: nowrap; }
.settings-content { max-height: min(760px, calc(100dvh - 112px)); overflow-y: auto; padding: 2px; }
.sms-preview { min-height: 48px; }
.sms-text { white-space: pre-wrap; overflow-wrap: anywhere; user-select: text; }
.mobile-label { display: none; }
.history-pages { margin-top: 14px; justify-content: flex-end; }

@media (min-width: 1600px) {
  .sms-content { max-width: 1520px; }
}

@media (min-width: 2400px) {
  .sms-content { max-width: 1840px; }
}

@media (min-width: 3200px) {
  .sms-content { max-width: 2080px; }
}

@media (max-width: 780px) {
  .sms-page { padding-top: 16px; }
  .sms-panel { padding: 14px; }
  .history-table, .history-table tbody, .history-table tr { display: block; }
  .history-table thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .history-table tr { border-top: 1px solid var(--el-border-color-lighter); padding: 8px 0; }
  .history-table td { display: grid; grid-template-columns: 6.5em minmax(0, 1fr); gap: 8px; padding: 4px 0; border: 0; }
  .result-cell { width: auto; }
  .result-line { flex-wrap: wrap; }
  .history-table .el-button { justify-self: start; }
  .mobile-label { display: inline; }
}
</style>
