<template>
  <details class="diagnostics" @toggle="toggle">
    <summary>{{ t('otpDetection.diagnostics') }}</summary>
    <div class="diagnostic-body">
      <p v-if="data.budget">{{ t('otpDetection.usage', data.budget) }}</p>
      <div v-if="data.counts?.length" class="counts">
        <el-tag v-for="item in data.counts" :key="item.reason" type="info" size="small">
          {{ reason(item.reason) }} · {{ item.count }}
        </el-tag>
      </div>
      <label>{{ t('otpDetection.preview') }}
        <el-select v-model="emailId" filterable remote clearable :remote-method="search" :loading="searching"
          :placeholder="t('otpDetection.search')" @change="selected">
          <el-option v-for="mail in data.emails" :key="mail.id" :value="mail.id"
            :label="[mail.subject || '#' + mail.id, mail.mailbox, mail.reason && reason(mail.reason)].filter(Boolean).join(' · ')" />
        </el-select>
      </label>
      <div v-if="preview" class="outcome">
        <strong>{{ reason(preview.reason) }} <code>{{ preview.code }}</code></strong>
        <div v-for="candidate in preview.candidates" :key="candidate.field + candidate.start" class="candidate">
          <span><code>{{ candidate.code }}</code> · {{ t(candidate.field === 'subject' ? 'otpSmsRuleSubject' : 'otpSmsRuleBody') }}
            · {{ t('otpDetection.position', { n: candidate.start + 1 }) }}
            <template v-if="candidate.excluded"> · {{ reason('excluded') }}</template>
          </span>
          <el-button v-if="candidate.template && !candidate.excluded" link size="small" @click="useTemplate(candidate)">{{ t('otpDetection.asRule') }}</el-button>
        </div>
        <span v-if="preview.result?.reason && preview.result.reason !== preview.reason">
          {{ t('otpDetection.decision') }} · {{ reason(preview.result.reason) }}
          <code v-if="picked">{{ picked }}</code>
        </span>
        <el-button v-if="preview.aiEligible && aiReady && !preview.result?.pick" :loading="testing" @click="inspect(true)">
          {{ t('otpDetection.previewAi') }}
        </el-button>
      </div>
    </div>
  </details>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { otpDiagnostics, previewOtp } from '@/request/setting.js'

defineProps({ aiReady: Boolean })
const emit = defineEmits(['template'])
const { t } = useI18n()
const data = ref({ emails: [] })
const emailId = ref(null)
const preview = ref(null)
const searching = ref(false)
const testing = ref(false)
const picked = computed(() => preview.value?.candidates.find(item => item.id === preview.value?.result?.pick)?.code)
const reason = value => t('otpDetection.' + value)
let searchId = 0
let previewId = 0

async function search(term = '') {
  const id = ++searchId
  searching.value = true
  try {
    const result = await otpDiagnostics(term)
    if (id === searchId) data.value = result
  } catch { /* The request client displays errors. */ }
  finally { if (id === searchId) searching.value = false }
}

function toggle(event) {
  if (event.target.open) search()
}

function selected() {
  preview.value = null
  inspect(false)
}

async function inspect(ai) {
  const id = ++previewId
  testing.value = Boolean(emailId.value)
  if (!emailId.value) return
  try {
    const result = await previewOtp(emailId.value, ai)
    if (id === previewId) preview.value = result
    if (ai) await search()
  } catch { /* The request client displays errors. */ }
  finally { if (id === previewId) testing.value = false }
}

function useTemplate(candidate) {
  emit('template', { sender: preview.value.sender, field: candidate.field, template: candidate.template })
}
</script>

<style scoped>
.diagnostics { border-top: 1px solid var(--el-border-color-lighter); padding-top: 10px; }
summary { cursor: pointer; font-weight: 600; }
.diagnostic-body, label, .outcome { display: grid; gap: 8px; min-width: 0; }
.diagnostic-body { padding-top: 10px; }
.diagnostic-body p { margin: 0; font-size: 13px; color: var(--el-text-color-secondary); }
.counts, .candidate { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }
.outcome { justify-items: start; }
</style>
