<template>
  <el-dialog
    v-model="visible"
    :title="isEdit ? $t('forwardSourceSetting') : $t('addForwardSource')"
    width="600px"
    align-center
    destroy-on-close
    class="forward-source-dialog"
    @closed="handleClosed"
  >
    <el-steps v-if="!isEdit" :active="step" finish-status="success" simple class="wizard-steps">
      <el-step :title="$t('forwardStepBasic')" />
      <el-step :title="$t('forwardStepGuide')" />
      <el-step :title="$t('forwardStepVerify')" />
    </el-steps>

    <!-- 第 1 步：选择服务商与基本信息 -->
    <div v-if="step === 0" class="step-body">
      <template v-if="!isEdit">
        <p class="step-tip">{{ $t('forwardStepBasicTip') }}</p>
        <div class="provider-grid">
          <button
            v-for="item in providers"
            :key="item.key"
            type="button"
            class="provider-card"
            :class="{ 'is-active': form.provider === item.key }"
            :style="{ '--provider-color': item.color }"
            @click="selectProvider(item.key)"
          >
            <span class="provider-icon">
              <Icon :icon="item.icon" width="24" height="24" />
            </span>
            <span class="provider-name">{{ $t(item.labelKey) }}</span>
          </button>
        </div>
      </template>

      <div class="form-grid">
        <div class="field">
          <label class="field-label">{{ $t('forwardOriginalEmail') }}</label>
          <el-input
            v-model="form.sourceEmail"
            :placeholder="$t('forwardSourceEmailPlaceholder')"
            clearable
            @blur="guessProvider"
          />
          <span v-if="!isEdit" class="field-hint">{{ $t('forwardOriginalEmailHint') }}</span>
        </div>
        <div class="field">
          <label class="field-label">{{ $t('forwardDisplayName') }}</label>
          <el-input
            v-model="form.displayName"
            :placeholder="$t('forwardDisplayNamePlaceholder')"
            maxlength="30"
          />
        </div>
        <div v-if="!isEdit" class="field">
          <label class="field-label">{{ $t('forwardDomain') }}</label>
          <el-select v-model="form.domain" :placeholder="$t('forwardDomain')">
            <el-option v-for="item in domainList" :key="item" :label="item" :value="item" />
          </el-select>
        </div>
        <div class="field">
          <label class="field-label">{{ $t('forwardReplyAccount') }}</label>
          <el-select v-model="form.replyAccountId" clearable :placeholder="$t('forwardReplyAccountMain')">
            <el-option :label="$t('forwardReplyAccountMain')" :value="0" />
            <el-option v-for="item in replyAccounts" :key="item.accountId" :label="item.email" :value="item.accountId" />
          </el-select>
        </div>
      </div>

      <div class="field">
        <div class="field-head">
          <label class="field-label">{{ $t('forwardAutoLabel') }}</label>
          <button type="button" class="link-btn" @click="createLabel">
            <Icon icon="ion:add-outline" width="12" height="12" />
            {{ $t('forwardCreateLabel') }}
          </button>
        </div>
        <el-select v-model="form.autoLabelId" clearable :placeholder="$t('forwardAutoLabelNone')">
          <el-option :label="$t('forwardAutoLabelNone')" :value="0" />
          <el-option v-for="item in labelStore.tags" :key="item.labelId" :label="item.name" :value="item.labelId" />
        </el-select>
        <span v-if="labelStore.tags.length" class="field-hint">{{ $t('forwardAutoLabelHint') }}</span>
        <span v-else class="field-hint is-warn">{{ $t('forwardNoLabels') }}</span>
      </div>

      <div v-if="isEdit" class="edit-switch">
        <div class="switch-text">
          <span class="switch-title">{{ $t('forwardStrictMatch') }}</span>
          <span class="switch-desc">{{ $t('forwardStrictMatchDesc') }}</span>
        </div>
        <el-switch v-model="form.strictMatch" :active-value="1" :inactive-value="0" />
      </div>
    </div>

    <!-- 第 2 步：复制专属地址 + 按服务商配置指引 -->
    <div v-else-if="step === 1" class="step-body">
      <p class="step-tip">{{ $t('forwardStepGuideTip') }}</p>

      <div class="address-card" :style="{ '--provider-color': provider.color }">
        <div class="address-head">
          <span class="provider-icon is-small">
            <Icon :icon="provider.icon" width="18" height="18" />
          </span>
          <span class="address-title">{{ $t('forwardReceiveAddress') }}</span>
        </div>
        <div class="address-row">
          <code class="address-text">{{ created.receiveEmail }}</code>
          <el-button type="primary" @click="copyText(created.receiveEmail)">
            {{ $t('copy') }}
          </el-button>
        </div>
        <div class="address-actions">
          <el-button v-if="provider.homepage" link type="primary" @click="openProvider">
            <Icon icon="mdi:open-in-new" width="13" height="13" />
            <span class="actions-gap">{{ $t('forwardOpenProvider') }}</span>
          </el-button>
          <button type="button" class="link-btn" @click="changeAddress">{{ $t('forwardChangeAddress') }}</button>
        </div>
      </div>

      <ol class="guide-list">
        <li v-for="(key, index) in provider.guideKeys" :key="key">
          <span class="guide-index">{{ index + 1 }}</span>
          <span class="guide-text">{{ $t(key) }}</span>
        </li>
      </ol>
    </div>

    <!-- 第 3 步：实时等待转发确认信 -->
    <div v-else class="step-body">
      <div v-if="verifyInfo" class="verify-card">
        <div class="verify-head">
          <Icon icon="mdi:email-check-outline" width="18" height="18" />
          <span>{{ $t('forwardVerifyReceived') }}</span>
        </div>
        <p class="verify-subject" v-if="verifyInfo.subject">{{ verifyInfo.subject }}</p>
        <div class="verify-line" v-if="verifyInfo.code">
          <span class="verify-label">{{ $t('forwardVerifyCode') }}</span>
          <code class="verify-code">{{ verifyInfo.code }}</code>
          <el-button size="small" @click="copyText(verifyInfo.code)">{{ $t('copy') }}</el-button>
        </div>
        <div class="verify-line" v-if="verifyInfo.link">
          <span class="verify-label">{{ $t('forwardVerifyLink') }}</span>
          <a class="verify-link" :href="verifyInfo.link" target="_blank" rel="noopener noreferrer">
            {{ $t('forwardOpenLink') }}
          </a>
        </div>
        <p class="verify-missing" v-if="!verifyInfo.subject && !verifyInfo.code && !verifyInfo.link">
          {{ $t('forwardVerifyEmailMissing') }}
        </p>
        <div class="verify-actions">
          <el-button @click="openVerifyEmail">{{ $t('forwardOpenEmail') }}</el-button>
        </div>
      </div>

      <div v-else class="verify-waiting">
        <span class="waiting-dot"></span>
        <span>{{ $t('forwardWaitingVerify') }}</span>
      </div>

      <p class="verify-tip">{{ $t('forwardVerifyTip') }}</p>
    </div>

    <template #footer>
      <template v-if="isEdit">
        <el-button @click="visible = false">{{ $t('cancel') }}</el-button>
        <el-button type="primary" :loading="saving" @click="saveEdit">{{ $t('save') }}</el-button>
      </template>
      <template v-else>
        <el-button v-if="step === 0" @click="visible = false">{{ $t('cancel') }}</el-button>
        <el-button v-if="step === 0" type="primary" :loading="creating" @click="createSource">
          {{ $t('forwardNext') }}
        </el-button>
        <template v-else-if="step === 1">
          <el-button @click="finish(false)">{{ $t('forwardSkipVerify') }}</el-button>
          <el-button type="primary" @click="step = 2">{{ $t('forwardNext') }}</el-button>
        </template>
        <template v-else>
          <el-button @click="finish(false)">{{ $t('forwardSkipVerify') }}</el-button>
          <el-button type="primary" :loading="activating" @click="finish(true)">
            {{ $t('forwardFinish') }}
          </el-button>
        </template>
      </template>
    </template>
  </el-dialog>
</template>

<script setup>
import { Icon } from '@iconify/vue'
import { computed, onMounted, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useSettingStore } from '@/store/setting.js'
import { useLabelStore } from '@/store/label.js'
import { useEmailStore } from '@/store/email.js'
import { useForwardSourceStore } from '@/store/forward-source.js'
import {
  forwardSourceCreate,
  forwardSourceMarkActive,
  forwardSourceResetAddress,
  forwardSourceUpdate
} from '@/request/forward-source.js'
import { accountList } from '@/request/account.js'
import { labelSave } from '@/request/label.js'
import { emailDetail } from '@/request/email.js'
import { onInboxMessage } from '@/websocket/client.js'
import { FORWARD_PROVIDERS, ForwardProviderEnum, guessProviderByEmail, providerMeta } from '@/enums/forward-source-enum.js'

const props = defineProps({
  modelValue: {
    type: Boolean,
    default: false
  },
  // 传入来源即为编辑模式
  source: {
    type: Object,
    default: null
  }
})

const emit = defineEmits(['update:modelValue', 'created'])

const { t } = useI18n()
const router = useRouter()
const settingStore = useSettingStore()
const labelStore = useLabelStore()
const emailStore = useEmailStore()
const forwardSourceStore = useForwardSourceStore()

const providers = FORWARD_PROVIDERS
const step = ref(0)
const creating = ref(false)
const saving = ref(false)
const activating = ref(false)
const created = ref(null)
const verifyInfo = ref(null)
const accounts = ref([])
let unsubscribe = null

const form = reactive({
  provider: ForwardProviderEnum.GMAIL,
  sourceEmail: '',
  displayName: '',
  domain: '',
  autoLabelId: 0,
  replyAccountId: 0,
  strictMatch: 0
})

const visible = computed({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value)
})

const isEdit = computed(() => Boolean(props.source?.sourceId))
const domainList = computed(() => settingStore.domainList || [])
const provider = computed(() => providerMeta(isEdit.value ? props.source?.provider : form.provider))
const replyAccounts = computed(() => accounts.value.filter(item => Number(item.kind || 0) === 0))

watch(() => props.modelValue, value => {
  forwardSourceStore.wizardOpen = value
  if (value) {
    reset()
  }
})

watch(() => props.source, () => {
  if (props.modelValue) {
    reset()
  }
})

// 默认域名取第一个可用域名，避免用户每次都要手动选。
watch(domainList, list => {
  if (!form.domain && list.length > 0) {
    form.domain = list[0]
  }
}, { immediate: true })

onMounted(() => {
  // 向导第 3 步靠这条推送实时刷出确认信卡片。
  unsubscribe = onInboxMessage(onWsMessage)
})

onBeforeUnmount(() => {
  unsubscribe?.()
})

function onWsMessage(payload) {
  if (payload?.type !== 'source_verify_received') return
  if (!created.value || Number(payload.sourceId) !== Number(created.value.sourceId)) return
  verifyInfo.value = payload.verification || {}
  forwardSourceStore.applyVerifyEvent(payload)
  step.value = 2
}

function reset() {
  step.value = 0
  creating.value = false
  saving.value = false
  activating.value = false
  created.value = null
  verifyInfo.value = null

  if (isEdit.value) {
    form.provider = props.source.provider || ForwardProviderEnum.CUSTOM
    form.sourceEmail = props.source.sourceEmail || ''
    form.displayName = props.source.displayName || ''
    form.domain = ''
    form.autoLabelId = Number(props.source.autoLabelId || 0)
    form.replyAccountId = Number(props.source.replyAccountId || 0)
    form.strictMatch = Number(props.source.strictMatch || 0)
  } else {
    form.provider = ForwardProviderEnum.GMAIL
    form.sourceEmail = ''
    form.displayName = ''
    form.domain = domainList.value[0] || ''
    form.autoLabelId = 0
    form.replyAccountId = 0
    form.strictMatch = 0
  }

  // force：用户在别处刚建过标签时也要能立刻选到。
  void labelStore.refresh(true)
  void loadAccounts()
}

async function loadAccounts() {
  try {
    const list = await accountList(0, 30, null)
    accounts.value = Array.isArray(list) ? list : []
  } catch (e) {
    console.error(e)
    accounts.value = []
  }
}

function selectProvider(key) {
  form.provider = key
}

// 用户填了原邮箱地址后自动切到匹配的服务商卡片，减少一步操作。
function guessProvider() {
  if (isEdit.value) return
  const guessed = guessProviderByEmail(form.sourceEmail)
  if (guessed) {
    form.provider = guessed
  }
}

// 自动标签原来只能选已有标签：账号里没有标签时下拉只剩「不自动打标签」。
// 这里支持就地创建，省去跳到标签管理再回来的路径。
async function createLabel() {
  let value = ''
  try {
    const result = await ElMessageBox.prompt(t('forwardCreateLabelPrompt'), t('forwardCreateLabel'), {
      confirmButtonText: t('confirm'),
      cancelButtonText: t('cancel'),
      inputValue: '',
      inputValidator: input => (String(input || '').trim() ? true : t('forwardLabelNameRequired'))
    })
    value = String(result?.value || '').trim()
  } catch (e) {
    if (e !== 'cancel' && e !== 'close') console.error(e)
    return
  }

  if (!value) return

  try {
    const row = await labelSave({ name: value, type: 0 })
    await labelStore.refresh(true)
    form.autoLabelId = row?.labelId || 0
    ElMessage({ message: t('saveSuccessMsg'), type: 'success', plain: true })
  } catch (e) {
    console.error(e)
  }
}

function openProvider() {
  if (!provider.value?.homepage) return
  window.open(provider.value.homepage, '_blank', 'noopener,noreferrer')
}

async function createSource() {
  if (creating.value) return
  if (!form.sourceEmail) {
    ElMessage({ message: t('forwardSourceEmailRequired'), type: 'error', plain: true })
    return
  }
  if (!form.domain) {
    ElMessage({ message: t('forwardDomainRequired'), type: 'error', plain: true })
    return
  }

  creating.value = true
  try {
    const source = await forwardSourceCreate({
      provider: form.provider,
      sourceEmail: form.sourceEmail.trim(),
      displayName: form.displayName.trim(),
      domain: form.domain,
      autoLabelId: form.autoLabelId || 0,
      replyAccountId: form.replyAccountId || 0
    })
    created.value = source
    forwardSourceStore.upsert(source)
    verifyInfo.value = Number(source.verifyEmailId) > 0 ? {} : null
    step.value = 1
  } catch (e) {
    console.error(e)
  } finally {
    creating.value = false
  }
}

async function changeAddress() {
  if (!created.value || creating.value) return
  creating.value = true
  try {
    const data = await forwardSourceResetAddress(created.value.sourceId, form.domain)
    created.value = { ...created.value, receiveEmail: data.receiveEmail, status: data.status }
    forwardSourceStore.upsert(created.value)
    verifyInfo.value = null
    ElMessage({ message: t('forwardAddressChanged'), type: 'success', plain: true })
  } catch (e) {
    console.error(e)
  } finally {
    creating.value = false
  }
}

async function finish(activate) {
  if (!created.value || activating.value) return
  activating.value = true
  try {
    if (activate) {
      const data = await forwardSourceMarkActive(created.value.sourceId)
      created.value = { ...created.value, status: data.status }
      forwardSourceStore.upsert(created.value)
    }
    emit('created', created.value)
    visible.value = false
  } catch (e) {
    console.error(e)
  } finally {
    activating.value = false
  }
}

async function saveEdit() {
  if (!props.source?.sourceId || saving.value) return
  saving.value = true
  try {
    const source = await forwardSourceUpdate({
      sourceId: props.source.sourceId,
      displayName: form.displayName.trim(),
      sourceEmail: form.sourceEmail.trim(),
      autoLabelId: form.autoLabelId || 0,
      replyAccountId: form.replyAccountId || 0,
      strictMatch: form.strictMatch
    })
    forwardSourceStore.upsert(source)
    emit('created', source)
    ElMessage({ message: t('saveSuccessMsg'), type: 'success', plain: true })
    visible.value = false
  } catch (e) {
    console.error(e)
  } finally {
    saving.value = false
  }
}

// 直接把确认信在详情页打开，用户不用再翻收件箱。
async function openVerifyEmail() {
  const emailId = Number(verifyInfo.value?.emailId || created.value?.verifyEmailId || 0)
  if (!emailId) return
  try {
    const detail = await emailDetail(emailId)
    emailStore.contentData.email = emailStore.toContentEmail(detail)
    emailStore.contentData.delType = 'logic'
    emailStore.contentData.showStar = true
    emailStore.contentData.showReply = false
    emailStore.contentData.showUnread = false
    emailStore.contentData.mailbox = 'inbox'
    visible.value = false
    await router.push({ name: 'content', params: { mailbox: 'inbox' } })
  } catch (e) {
    console.error(e)
  }
}

async function copyText(value) {
  try {
    await navigator.clipboard.writeText(String(value || ''))
    ElMessage({ message: t('copySuccessMsg'), type: 'success', plain: true })
  } catch (e) {
    console.error(e)
    ElMessage({ message: t('copyFailMsg'), type: 'error', plain: true })
  }
}

function handleClosed() {
  forwardSourceStore.wizardOpen = false
  step.value = 0
  created.value = null
  verifyInfo.value = null
}
</script>

<!-- 弹窗被 teleport 到 body，尺寸/滚动样式必须写在非 scoped 块里 -->
<style>
.forward-source-dialog {
  max-width: 96vw;
}

.forward-source-dialog .el-dialog__body {
  max-height: min(72vh, 680px);
  overflow-y: auto;
  padding-top: 6px;
}

.forward-source-dialog .el-dialog__header {
  padding-bottom: 8px;
}
</style>

<style scoped lang="scss">
.wizard-steps {
  margin-bottom: 18px;
  background: transparent;

  :deep(.el-step__title) {
    font-size: 13px;
  }
}

.step-body {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-height: 300px;
}

.step-tip {
  margin: 0;
  font-size: 13px;
  line-height: 1.65;
  color: var(--secondary-text-color);
}

.provider-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;

  @media (max-width: 720px) {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

.provider-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 15px 8px 12px;
  border-radius: 12px;
  border: 1px solid var(--el-border-color-lighter);
  background: var(--surface-card);
  color: var(--el-text-color-primary);
  cursor: pointer;
  transition: border-color 0.15s ease, background-color 0.15s ease, transform 0.15s ease;

  .provider-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 38px;
    height: 38px;
    border-radius: 11px;
    color: var(--provider-color);
    background: color-mix(in srgb, var(--provider-color) 12%, transparent);
  }

  .provider-name {
    font-size: 12.5px;
    font-weight: 500;
    white-space: nowrap;
  }

  &:hover {
    border-color: color-mix(in srgb, var(--provider-color) 55%, transparent);
  }

  &.is-active {
    border-color: var(--provider-color);
    background: color-mix(in srgb, var(--provider-color) 9%, transparent);
    box-shadow: 0 0 0 1px color-mix(in srgb, var(--provider-color) 35%, transparent) inset;
  }
}

.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px 16px;

  @media (max-width: 720px) {
    grid-template-columns: minmax(0, 1fr);
  }
}

.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}

.field-label {
  font-size: 12.5px;
  font-weight: 500;
  color: var(--el-text-color-regular);
}

.field-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.field-hint {
  font-size: 11.5px;
  line-height: 1.5;
  color: var(--secondary-text-color);

  &.is-warn {
    color: var(--el-color-warning-dark-2);
  }
}

.link-btn {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: 12px;
  color: var(--el-color-primary);
  cursor: pointer;
  background: none;
  border: 0;
  padding: 0;

  &:hover {
    text-decoration: underline;
  }
}

.edit-switch {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 14px;
  border-radius: 10px;
  background: var(--surface-subtle, var(--base-fill));

  .switch-text {
    display: flex;
    flex-direction: column;
    gap: 3px;
  }

  .switch-title {
    font-size: 13px;
    color: var(--el-text-color-primary);
  }

  .switch-desc {
    font-size: 11.5px;
    color: var(--secondary-text-color);
    line-height: 1.5;
  }
}

.address-card {
  border: 1px solid var(--el-border-color-lighter);
  border-left: 3px solid var(--provider-color);
  border-radius: 12px;
  padding: 16px 18px;
  background: var(--surface-subtle, var(--base-fill));

  .address-head {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 13px;
    font-weight: 500;
    color: var(--el-text-color-regular);
    margin-bottom: 12px;
  }

  .provider-icon.is-small {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    border-radius: 8px;
    color: var(--provider-color);
    background: color-mix(in srgb, var(--provider-color) 12%, transparent);
  }

  .address-row {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .address-text {
    flex: 1;
    min-width: 0;
    font-size: 16px;
    font-weight: 600;
    letter-spacing: 0.01em;
    color: var(--el-text-color-primary);
    word-break: break-all;
  }

  .address-actions {
    margin-top: 12px;
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 14px;

    .actions-gap {
      margin-left: 3px;
    }
  }
}

.guide-list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 12px;

  li {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    font-size: 13.5px;
    line-height: 1.65;
    color: var(--el-text-color-primary);
  }

  .guide-index {
    flex-shrink: 0;
    width: 20px;
    height: 20px;
    border-radius: 50%;
    background: var(--el-color-primary-light-9);
    color: var(--el-color-primary);
    font-size: 11.5px;
    font-weight: 600;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    margin-top: 1px;
  }
}

.verify-waiting {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 22px 18px;
  border-radius: 12px;
  border: 1px dashed var(--el-border-color);
  color: var(--secondary-text-color);
  font-size: 13.5px;

  .waiting-dot {
    width: 9px;
    height: 9px;
    border-radius: 50%;
    background: var(--el-color-warning);
    animation: verify-pulse 1.2s ease-in-out infinite;
  }
}

@keyframes verify-pulse {
  0%, 100% { opacity: 0.35; }
  50% { opacity: 1; }
}

.verify-card {
  border: 1px solid var(--el-color-success-light-5);
  background: var(--el-color-success-light-9);
  border-radius: 12px;
  padding: 16px 18px;

  .verify-head {
    display: flex;
    align-items: center;
    gap: 7px;
    font-size: 13.5px;
    font-weight: 600;
    color: var(--el-color-success);
    margin-bottom: 10px;
  }

  .verify-subject {
    margin: 0 0 12px;
    font-size: 13px;
    color: var(--el-text-color-regular);
    word-break: break-word;
  }

  .verify-line {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-bottom: 10px;
    font-size: 13px;
  }

  .verify-label {
    color: var(--secondary-text-color);
    flex-shrink: 0;
  }

  .verify-code {
    font-size: 17px;
    font-weight: 700;
    letter-spacing: 1.5px;
    color: var(--el-text-color-primary);
  }

  .verify-link {
    color: var(--el-color-primary);
    word-break: break-all;
  }

  .verify-missing {
    margin: 0 0 12px;
    font-size: 13px;
    color: var(--el-text-color-regular);
  }

  .verify-actions {
    display: flex;
    justify-content: flex-end;
  }
}

.verify-tip {
  margin: 0;
  font-size: 12.5px;
  color: var(--secondary-text-color);
  line-height: 1.6;
}
</style>
