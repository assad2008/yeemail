<template>
  <section v-loading="loading && !settings" class="otp-sms">
    <template v-if="settings">
      <div class="otp-sms-heading">
        <span>{{ $t('otpSmsEnable') }}</span>
        <el-switch v-model="form.enabled" :aria-label="$t('otpSmsEnable')" />
      </div>
      <el-alert v-if="!settings.ready" :title="$t(settings.gatewayProblem || 'otpSmsGatewayMissing')" type="warning" :closable="false" show-icon />
      <label>
        {{ $t('otpSmsMailboxes') }}
        <el-select
          v-model="form.accountIds" class="mailbox-select" multiple filterable
          :placeholder="$t('otpSmsMailboxHint')" :aria-label="$t('otpSmsMailboxes')"
        >
          <el-option v-for="mailbox in mailboxOptions" :key="mailbox.accountId"
            :value="mailbox.accountId" :label="mailbox.label" />
        </el-select>
      </label>
      <label>
        {{ $t('otpSmsPhone') }}
        <el-input v-model="form.phone" :placeholder="$t('otpSmsPhoneHint')" maxlength="22" inputmode="tel" />
      </label>
      <label>
        {{ $t('otpSmsSenders') }}
        <el-input v-model="form.senders" type="textarea" :rows="2" :placeholder="$t('otpSmsSendersHint')" />
      </label>
      <label>
        {{ $t('otpDetection.mode') }}
        <el-select v-model="form.mode" :aria-label="$t('otpDetection.mode')">
          <el-option v-for="mode in ['rules', 'trial', 'assist']" :key="mode" :value="mode" :label="$t('otpDetection.' + mode)" />
        </el-select>
      </label>
      <small v-if="form.mode !== 'rules'">{{ $t(settings.aiReady ? 'otpDetection.budgetHint' : 'otpDetection.unconfigured') }}</small>
      <div class="otp-sms-heading">
        <span>{{ $t('otpSmsMarkRead') }}</span>
        <el-switch v-model="form.markRead" :aria-label="$t('otpSmsMarkRead')" />
      </div>
      <small>{{ $t('otpSmsMarkReadHint') }}</small>
      <fieldset class="otp-rules">
        <legend>{{ $t('otpSmsRules') }}</legend>
        <p>{{ $t('otpSmsRulesHint', { placeholder: '{code}' }) }}</p>
        <div v-for="rule in form.rules" :key="rule.id" class="otp-rule">
          <label>
            {{ $t('otpSmsRuleSender') }}
            <el-input v-model="rule.sender" placeholder="example.com" maxlength="254" />
          </label>
          <label>
            {{ $t('otpSmsRuleField') }}
            <el-select v-model="rule.field" :aria-label="$t('otpSmsRuleField')">
              <el-option :label="$t('otpSmsRuleSubject')" value="subject" />
              <el-option :label="$t('otpSmsRuleBody')" value="body" />
            </el-select>
          </label>
          <label>
            {{ $t('otpSmsRuleTemplate') }}
            <el-input v-model="rule.template" :placeholder="$t('otpSmsRuleExample', { placeholder: '{code}' })" maxlength="160" />
          </label>
          <el-button link type="danger" @click="removeRule(rule.id)">{{ $t('otpSmsRuleRemove') }}</el-button>
        </div>
        <el-button size="small" :disabled="form.rules.length >= 20" @click="addRule">{{ $t('otpSmsRuleAdd') }}</el-button>
      </fieldset>
      <div class="otp-sms-actions">
        <el-button size="small" type="primary" :loading="saving" @click="save">
          {{ $t('otpSmsSave') }}
        </el-button>
        <el-button size="small" :loading="testing" :disabled="!settings.ready || !settings.phone || form.phone !== settings.phone" @click="test">
          {{ $t('otpSmsTest') }}
        </el-button>
      </div>
      <OtpDiagnostics :key="settingsVersion" :ai-ready="settings.aiReady" @template="appendTemplate" />
    </template>
    <el-button v-else-if="!loading" link size="small" type="primary" @click="refresh()">{{ $t('refresh') }}</el-button>
  </section>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { useI18n } from 'vue-i18n'
import { otpSmsSettings, saveOtpSmsSettings, sendOtpSmsTest } from '@/request/setting.js'
import OtpDiagnostics from './otp-diagnostics.vue'

const { t } = useI18n()
const emit = defineEmits(['test-queued'])
const settings = ref(null)
const form = reactive({ enabled: false, phone: '', senders: '', accountIds: [], rules: [], mode: 'rules', markRead: false })
const settingsVersion = ref(0)
const loading = ref(false)
const saving = ref(false)
const testing = ref(false)
let nextRuleId = 0

const mailboxOptions = computed(() => {
  const mailboxes = settings.value?.mailboxes || []
  const addressCounts = new Map()
  for (const { address } of mailboxes) {
    addressCounts.set(address, (addressCounts.get(address) || 0) + 1)
  }
  return mailboxes.map(({ accountId, name, address, receiveEmail, active }) => {
    const displayName = name && name !== address ? `${name} · ` : ''
    const deliveryAddress = addressCounts.get(address) > 1 && receiveEmail !== address ? ` (${receiveEmail})` : ''
    const status = active ? '' : ` · ${t('otpSmsInactive')}`
    return { accountId, label: `${displayName}${address}${deliveryAddress}${status}` }
  })
})

function apply(data) {
  settings.value = data
  settingsVersion.value++
  form.mode = data.mode || 'rules'
  form.markRead = Boolean(data.markRead)
  form.enabled = data.enabled
  form.phone = data.phone
  form.senders = data.senders.replaceAll(',', '\n')
  form.accountIds = [...data.accountIds]
  form.rules = (data.rules || []).map(rule => ({ ...rule, id: ++nextRuleId }))
}

function addRule() {
  form.rules.push({ id: ++nextRuleId, sender: '', field: 'body', template: '' })
}

function appendTemplate(rule) {
  if (form.rules.length >= 20) return ElMessage.warning(t('otpDetection.ruleLimit'))
  if (form.rules.some(item => item.sender === rule.sender && item.field === rule.field && item.template === rule.template)) return
  form.rules.push({ ...rule, id: ++nextRuleId })
  ElMessage.success(t('otpDetection.ruleAdded'))
}

function removeRule(id) {
  form.rules = form.rules.filter(rule => rule.id !== id)
}

async function refresh() {
  if (loading.value || saving.value) return
  loading.value = true
  try {
    apply(await otpSmsSettings())
  } catch {
    // 请求层负责显示接口错误。
  } finally {
    loading.value = false
  }
}

async function save() {
  saving.value = true
  try {
    const rules = form.rules.map(({ sender, field, template }) => ({ sender, field, template }))
    apply(await saveOtpSmsSettings({ ...form, rules }))
    ElMessage.success(t('saveSuccessMsg'))
  } catch {
    // 请求层负责显示接口错误。
  } finally {
    saving.value = false
  }
}

async function test() {
  testing.value = true
  try {
    await sendOtpSmsTest()
    ElMessage.success(t('otpSmsTestQueued'))
    emit('test-queued')
  } catch {
    // 请求层负责显示接口错误。
  } finally {
    testing.value = false
  }
}

onMounted(() => refresh())
</script>

<style scoped>
.otp-sms {
  display: grid;
  gap: 10px;
  min-height: 32px;
}
.otp-sms-heading, .otp-sms-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 6px;
}
.otp-sms label { display: grid; gap: 4px; min-width: 0; }
.otp-sms .el-select { width: 100%; }
.mailbox-select :deep(.el-select__selection) { flex-wrap: wrap; }
.otp-rules {
  min-width: 0;
  margin: 4px 0;
  padding: 10px 12px 12px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 8px;
}
.otp-rules legend { padding: 0 4px; font-weight: 600; }
.otp-rules p { margin: 0 0 10px; color: var(--el-text-color-secondary); font-size: 13px; }
.otp-rule {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(7em, .45fr) minmax(0, 1.35fr) auto;
  align-items: end;
  gap: 8px;
  margin-bottom: 10px;
}
.otp-rule .el-button { min-height: 32px; justify-self: start; }
@media (max-width: 680px) {
  .otp-rule { grid-template-columns: minmax(0, 1fr) minmax(7em, .65fr); }
  .otp-rule label:nth-child(3) { grid-column: 1 / -1; }
}
</style>
