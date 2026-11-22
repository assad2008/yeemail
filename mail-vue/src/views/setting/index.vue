<template>
  <div class="settings-page">
    <el-scrollbar height="100%">
      <div class="settings-body">
        <div class="settings-grid">
          <section class="setting-card">
            <div class="card-head">
              <span class="card-icon"><Icon icon="mynaui:user" width="18" height="18" /></span>
              <h3 class="card-title">{{ $t('profile') }}</h3>
            </div>

            <div class="account-summary">
              <span class="account-avatar">{{ accountInitial }}</span>
              <div class="account-meta">
                <div class="account-name-row">
                  <template v-if="setNameShow">
                    <el-input
                      v-model="accountName"
                      class="account-name-input"
                      size="small"
                      @keyup.enter="setName"
                    />
                    <el-button type="primary" size="small" @click="setName">{{ $t('save') }}</el-button>
                    <el-button size="small" @click="setNameShow = false">{{ $t('cancel') }}</el-button>
                  </template>
                  <template v-else>
                    <span class="account-name">{{ userStore.user.name || userStore.user.email }}</span>
                    <button type="button" class="text-btn" @click="showSetName">{{ $t('change') }}</button>
                  </template>
                </div>
                <button type="button" class="account-email" :title="$t('copyAddress')" @click="copyEmail">
                  <span>{{ userStore.user.email }}</span>
                  <svg class="copy-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                    <rect x="9" y="9" width="12" height="12" rx="2.5" />
                    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                  </svg>
                </button>
              </div>
            </div>

            <div class="card-rows">
              <div class="setting-row">
                <div class="row-label">
                  <span class="row-title">{{ $t('accountRole') }}</span>
                </div>
                <div class="row-value">
                  <el-tag size="small" effect="plain" round>{{ userStore.user.role?.name || '-' }}</el-tag>
                </div>
              </div>

              <div class="setting-row">
                <div class="row-label">
                  <span class="row-title">{{ $t('password') }}</span>
                </div>
                <div class="row-value">
                  <el-button plain @click="pwdShow = true">{{ $t('changePwdBtn') }}</el-button>
                </div>
              </div>
            </div>
          </section>

          <section class="setting-card">
            <div class="card-head">
              <span class="card-icon"><Icon icon="solar:bell-linear" width="18" height="18" /></span>
              <h3 class="card-title">{{ $t('notifySend') }}</h3>
            </div>
            <div class="card-rows">
              <div class="setting-row">
                <div class="row-label">
                  <span class="row-title">{{ $t('desktopNotify') }}</span>
                  <span class="row-desc">{{ $t('desktopNotifyDesc') }}</span>
                </div>
                <div class="row-value">
                  <el-switch :model-value="notifyOn" @change="toggleNotify" />
                </div>
              </div>

              <div class="setting-row">
                <div class="row-label">
                  <span class="row-title">{{ $t('undoSendSetting') }}</span>
                  <span class="row-desc">{{ $t('undoSendSettingDesc') }}</span>
                </div>
                <div class="row-value">
                  <el-select v-model="undoSecondsValue" class="undo-select" @change="saveUndoSeconds">
                    <el-option :label="$t('undoDisabled')" :value="0" />
                    <el-option v-for="item in undoOptions" :key="item" :label="`${item} ${$t('seconds')}`" :value="item" />
                  </el-select>
                </div>
              </div>

              <div class="setting-row">
                <div class="row-label">
                  <span class="row-title">{{ $t('noticeTitle') }}</span>
                  <span class="row-desc">{{ $t('noticeRowDesc') }}</span>
                </div>
                <div class="row-value">
                  <el-button @click="uiStore.showNotice()">{{ $t('viewNotice') }}</el-button>
                </div>
              </div>
            </div>
          </section>

          <section class="setting-card">
            <div class="card-head">
              <span class="card-icon"><Icon icon="solar:palette-linear" width="18" height="18" /></span>
              <h3 class="card-title">{{ $t('appearance') }}</h3>
            </div>
            <div class="card-rows">
              <div class="setting-row">
                <div class="row-label">
                  <span class="row-title">{{ $t('preferredLanguage') }}</span>
                </div>
                <div class="row-value">
                  <el-select
                    :model-value="langSelect"
                    class="language-select"
                    placeholder="Select"
                    @change="changeLang"
                  >
                    <el-option label="中文" value="zh" @pointerdown.prevent.stop="changeLang('zh')"/>
                    <el-option label="English" value="en" @pointerdown.prevent.stop="changeLang('en')"/>
                  </el-select>
                </div>
              </div>

              <div class="setting-row row-align-top theme-row">
                <div class="row-label">
                  <span class="row-title">{{ $t('themeStyle') }}</span>
                </div>
                <div class="row-value">
                  <ThemeSelector />
                </div>
              </div>
            </div>
          </section>

          <section class="setting-card">
            <div class="card-head">
              <span class="card-icon"><Icon icon="bi:pen" width="16" height="16" /></span>
              <h3 class="card-title">{{ $t('signature') }}</h3>
            </div>
            <div class="signature-body">
              <el-input
                v-model="signatureText"
                type="textarea"
                :rows="6"
                maxlength="3000"
                :placeholder="$t('signaturePlaceholder')"
              />
              <div class="signature-foot">
                <span class="setting-desc">{{ $t('signatureGlobalDesc') }}</span>
                <el-button type="primary" :loading="signatureLoading" @click="saveSignature">
                  {{ $t('save') }}
                </el-button>
              </div>
            </div>
          </section>

          <section class="setting-card is-wide">
            <div class="card-head">
              <span class="card-icon"><Icon icon="solar:filter-linear" width="18" height="18" /></span>
              <h3 class="card-title">{{ $t('mailRules') }}</h3>
              <div class="card-actions">
                <el-button type="primary" plain size="small" @click="openRule()">{{ $t('addRule') }}</el-button>
              </div>
            </div>
            <p class="card-desc">{{ $t('mailRulesDesc') }}</p>

            <ul v-if="rules.length" class="item-list">
              <li v-for="rule in rules" :key="rule.ruleId" class="item-row">
                <div class="item-info">
                  <div class="item-name">{{ rule.name || $t('untitledRule') }}</div>
                  <div class="item-desc">{{ ruleSummary(rule) }}</div>
                </div>
                <div class="item-actions">
                  <el-switch :model-value="rule.enabled === 1" @change="toggleRule(rule, $event)" />
                  <el-button link type="primary" @click="openRule(rule)">{{ $t('change') }}</el-button>
                  <el-button link type="danger" @click="removeRule(rule)">{{ $t('delete') }}</el-button>
                </div>
              </li>
            </ul>
            <div v-else class="empty-state">{{ $t('noRules') }}</div>
          </section>

          <section class="setting-card is-wide">
            <div class="card-head">
              <span class="card-icon"><Icon icon="solar:clock-circle-linear" width="18" height="18" /></span>
              <h3 class="card-title">{{ $t('outbox') }}</h3>
              <div class="card-actions">
                <el-button size="small" plain @click="loadOutbox">{{ $t('refresh') }}</el-button>
              </div>
            </div>

            <ul v-if="outboxJobs.length" class="item-list">
              <li v-for="job in outboxJobs" :key="job.outboxId" class="item-row">
                <div class="item-info">
                  <div class="item-name">{{ job.subject || $t('noSubject') }}</div>
                  <div class="item-desc">{{ outboxSummary(job) }}</div>
                </div>
                <div class="item-actions">
                  <el-tag size="small" :type="outboxTagType(job.status)">{{ outboxStatusLabel(job.status) }}</el-tag>
                  <el-button v-if="job.status === 'pending' || job.status === 'failed'" link type="danger" @click="cancelOutbox(job)">{{ $t('cancel') }}</el-button>
                  <el-button v-if="job.status === 'failed'" link type="primary" @click="retryOutbox(job)">{{ $t('retry') }}</el-button>
                </div>
              </li>
            </ul>
            <div v-else class="empty-state">{{ $t('noOutbox') }}</div>
          </section>

          <section v-perm="'my:delete'" class="setting-card is-wide danger-card">
            <div class="danger-body">
              <div class="danger-text">
                <h3 class="danger-title">
                  <Icon icon="fe:warning" width="16" height="16" />
                  <span>{{ $t('deleteUser') }}</span>
                </h3>
                <p class="danger-desc">{{ $t('delAccountMsg') }}</p>
              </div>
              <el-button type="danger" plain @click="deleteConfirm">{{ $t('deleteUserBtn') }}</el-button>
            </div>
          </section>
        </div>
      </div>

      <el-dialog v-model="ruleShow" class="setting-dialog" :title="ruleForm.ruleId ? $t('editRule') : $t('addRule')" width="680">
        <div class="rule-form">
          <div class="rule-form-row">
            <span class="rule-form-label">{{ $t('ruleName') }}</span>
            <el-input v-model="ruleForm.name" maxlength="60" />
          </div>

          <div class="rule-form-row">
            <span class="rule-form-label">{{ $t('ruleMatch') }}</span>
            <el-radio-group v-model="ruleForm.matchType">
              <el-radio value="all">{{ $t('matchAll') }}</el-radio>
              <el-radio value="any">{{ $t('matchAny') }}</el-radio>
            </el-radio-group>
          </div>

          <div class="rule-form-block">
            <div class="rule-form-label">{{ $t('ruleConditions') }}</div>
            <div class="rule-line" v-for="(item, index) in ruleForm.conditions" :key="'c' + index">
              <el-select v-model="item.field" class="rule-field" @change="onRuleFieldChange(item)">
                <el-option v-for="field in ruleFields" :key="field.value" :value="field.value" :label="field.label" />
              </el-select>
              <el-input v-if="item.field === 'header'" v-model="item.headerName" class="rule-header" :placeholder="$t('headerName')" />
              <template v-if="item.field === 'aiCategory'">
                <el-select v-model="item.value" class="rule-op">
                  <el-option value="*" :label="$t('aiCategoryAny')" />
                  <el-option value="security" :label="$t('aiCategorySecurity')" />
                  <el-option value="billing" :label="$t('aiCategoryBilling')" />
                  <el-option value="notification" :label="$t('aiCategoryNotification')" />
                  <el-option value="personal" :label="$t('aiCategoryPersonal')" />
                  <el-option value="promo" :label="$t('aiCategoryPromo')" />
                  <el-option value="spam" :label="$t('aiCategorySpam')" />
                </el-select>
              </template>
              <template v-else>
                <el-select v-model="item.op" class="rule-op">
                  <el-option v-for="op in ruleOps" :key="op.value" :value="op.value" :label="op.label" />
                </el-select>
                <el-input v-if="item.op !== 'exists'" v-model="item.value" class="rule-value" :placeholder="$t('ruleValue')" />
              </template>
              <el-button link type="danger" @click="ruleForm.conditions.splice(index, 1)">{{ $t('delete') }}</el-button>
            </div>
            <el-button link type="primary" @click="addCondition">+ {{ $t('addCondition') }}</el-button>
          </div>

          <div class="rule-form-block">
            <div class="rule-form-label">{{ $t('ruleActions') }}</div>
            <div class="rule-line" v-for="(item, index) in ruleForm.actions" :key="'a' + index">
              <el-select v-model="item.type" class="rule-field">
                <el-option value="forward" :label="$t('forward')" />
                <el-option value="delete" :label="$t('delete')" />
                <el-option value="markRead" :label="$t('markAsRead')" />
                <el-option value="archive" :label="$t('archive')" />
              </el-select>
              <el-input v-if="item.type === 'forward'" v-model="item.value" class="rule-value" :placeholder="$t('forwardTo')" />
              <el-button link type="danger" @click="ruleForm.actions.splice(index, 1)">{{ $t('delete') }}</el-button>
            </div>
            <el-button link type="primary" @click="addAction">+ {{ $t('addAction') }}</el-button>
          </div>

          <div class="rule-form-row">
            <span class="rule-form-label">{{ $t('ruleStop') }}</span>
            <el-switch v-model="ruleForm.stop" :active-value="1" :inactive-value="0" />
            <span class="rule-hint">{{ $t('ruleStopDesc') }}</span>
          </div>
        </div>
        <template #footer>
          <el-button @click="ruleShow = false">{{ $t('cancel') }}</el-button>
          <el-button type="primary" :loading="ruleSaving" @click="saveRule">{{ $t('save') }}</el-button>
        </template>
      </el-dialog>

      <el-dialog v-model="pwdShow" class="setting-dialog" :title="$t('changePassword')" width="380" @closed="resetPwdForm">
        <div class="pwd-form">
          <el-input type="password" show-password :placeholder="$t('newPassword')" v-model="form.password" autocomplete="new-password" @keyup.enter="submitPwd"/>
          <el-input type="password" show-password :placeholder="$t('confirmPassword')" v-model="form.newPwd" autocomplete="new-password" @keyup.enter="submitPwd"/>
        </div>
        <template #footer>
          <el-button @click="pwdShow = false">{{ $t('cancel') }}</el-button>
          <el-button type="primary" :loading="setPwdLoading" @click="submitPwd">{{ $t('save') }}</el-button>
        </template>
      </el-dialog>
    </el-scrollbar>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref, watch, defineOptions } from 'vue'
import { Icon } from "@iconify/vue";
import { resetPassword, userDelete } from "@/request/my.js";
import { ruleDelete, ruleList, ruleSave } from "@/request/rule.js";
import { outboxDelete, outboxList, outboxRetry } from "@/request/outbox.js";
import { useUserStore } from "@/store/user.js";
import router from "@/router/index.js";
import { accountSetName } from "@/request/account.js";
import { setMySignature } from "@/request/my.js";
import { requestNotifyPermission, setNotifyEnabled, isNotifyEnabled } from "@/utils/notify.js";
import { getUndoSeconds, setUndoSeconds } from "@/utils/send-queue.js";
import { useAccountStore } from "@/store/account.js";
import { useI18n } from "vue-i18n";
import { useSettingStore } from "@/store/setting.js";
import { useUiStore } from "@/store/ui.js";
import ThemeSelector from "@/components/theme-selector/index.vue";

const { t } = useI18n()
const accountStore = useAccountStore()
const settingStore = useSettingStore()
const uiStore = useUiStore()
const userStore = useUserStore();
const setPwdLoading = ref(false)
const setNameShow = ref(false)
const accountName = ref(null)
const langSelect = ref(settingStore.lang)
const signatureText = ref(userStore.user.signature || '')
const signatureLoading = ref(false)
const notifyOn = ref(isNotifyEnabled())
const undoSecondsValue = ref(getUndoSeconds())
const undoOptions = [3, 5, 8, 10]
const accountInitial = computed(() => (userStore.user.email || '?').charAt(0).toUpperCase())

watch(() => userStore.user.signature, value => {
  if (value !== undefined) {
    signatureText.value = value || ''
  }
})

async function saveSignature() {
  if (signatureLoading.value) return
  signatureLoading.value = true
  try {
    const value = await setMySignature(signatureText.value)
    userStore.user.signature = value || ''
    ElMessage({ message: t('signatureSaved'), type: 'success', plain: true })
  } finally {
    signatureLoading.value = false
  }
}

async function toggleNotify(value) {
  if (!value) {
    setNotifyEnabled(false)
    notifyOn.value = false
    return
  }

  const permission = await requestNotifyPermission()
  if (permission === 'granted') {
    setNotifyEnabled(true)
    notifyOn.value = true
    ElMessage({ message: t('desktopNotifyOn'), type: 'success', plain: true })
    return
  }

  notifyOn.value = false
  setNotifyEnabled(false)
  ElMessage({
    message: permission === 'unsupported' ? t('desktopNotifyUnsupported') : t('desktopNotifyDenied'),
    type: 'warning',
    plain: true
  })
}

function saveUndoSeconds(value) {
  setUndoSeconds(value)
}

const rules = ref([])
const ruleShow = ref(false)
const ruleSaving = ref(false)
const outboxJobs = ref([])
const ruleForm = reactive({
  ruleId: 0,
  name: '',
  enabled: 1,
  matchType: 'all',
  conditions: [],
  actions: [],
  stop: 0,
  sort: 0
})

const ruleFields = computed(() => [
  { value: 'from', label: t('fieldFrom') },
  { value: 'fromName', label: t('fieldFromName') },
  { value: 'to', label: t('fieldTo') },
  { value: 'subject', label: t('fieldSubject') },
  { value: 'text', label: t('fieldText') },
  { value: 'header', label: t('fieldHeader') },
  { value: 'aiCategory', label: t('fieldAiCategory') }
])

const ruleOps = computed(() => [
  { value: 'contains', label: t('opContains') },
  { value: 'equals', label: t('opEquals') },
  { value: 'startsWith', label: t('opStartsWith') },
  { value: 'endsWith', label: t('opEndsWith') },
  { value: 'exists', label: t('opExists') }
])

// AI 分类只做枚举匹配，切到该字段时固定 equals，避免用户配出无效组合。
function onRuleFieldChange(item) {
  if (item.field === 'aiCategory') {
    item.op = 'equals'
    if (!item.value) {
      item.value = '*'
    }
  }
}

function categoryLabel(value) {
  const keys = {
    security: 'aiCategorySecurity',
    billing: 'aiCategoryBilling',
    notification: 'aiCategoryNotification',
    personal: 'aiCategoryPersonal',
    promo: 'aiCategoryPromo',
    spam: 'aiCategorySpam'
  }
  return t(keys[value] || 'aiCategoryAny')
}

onMounted(() => {
  loadRules()
  loadOutbox()
})

async function loadRules() {
  try {
    const list = await ruleList()
    rules.value = Array.isArray(list) ? list : []
  } catch (e) {
    console.error(e)
  }
}

function openRule(rule) {
  ruleForm.ruleId = rule?.ruleId || 0
  ruleForm.name = rule?.name || ''
  ruleForm.enabled = rule?.enabled ?? 1
  ruleForm.matchType = rule?.matchType || 'all'
  ruleForm.stop = rule?.stop ?? 0
  ruleForm.sort = rule?.sort || 0
  ruleForm.conditions = rule
      ? rule.conditions.map(condition => ({...condition}))
      : [{ field: 'from', op: 'contains', value: '', headerName: '' }]
  ruleForm.actions = rule
      ? rule.actions.map(action => ({...action}))
      : [{ type: 'markRead', value: '' }]
  ruleShow.value = true
}

function addCondition() {
  if (ruleForm.conditions.length >= 10) {
    return
  }
  ruleForm.conditions.push({ field: 'from', op: 'contains', value: '', headerName: '' })
}

function addAction() {
  if (ruleForm.actions.length >= 10) {
    return
  }
  ruleForm.actions.push({ type: 'markRead', value: '' })
}

async function saveRule() {
  if (ruleSaving.value) {
    return
  }

  ruleSaving.value = true
  try {
    await ruleSave({
      ...ruleForm,
      conditions: ruleForm.conditions.map(condition => ({...condition})),
      actions: ruleForm.actions.map(action => ({...action}))
    })
    ruleShow.value = false
    ElMessage({ message: t('ruleSaved'), type: 'success', plain: true })
    await loadRules()
  } catch (e) {
    ElMessage({ message: e?.message || t('saveFailMsg'), type: 'error', plain: true })
  } finally {
    ruleSaving.value = false
  }
}

async function toggleRule(rule, enabled) {
  try {
    await ruleSave({ ...rule, enabled: enabled ? 1 : 0 })
    await loadRules()
  } catch (e) {
    ElMessage({ message: e?.message || t('saveFailMsg'), type: 'error', plain: true })
    await loadRules()
  }
}

function removeRule(rule) {
  ElMessageBox.confirm(t('delConfirm', { msg: rule.name || t('untitledRule') }), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    type: 'warning'
  }).then(async () => {
    await ruleDelete(rule.ruleId)
    await loadRules()
    ElMessage({ message: t('ruleDeleted'), type: 'success', plain: true })
  }).catch(() => {
  })
}

function fieldLabel(condition) {
  if (condition.field === 'header') {
    return `${t('fieldHeader')} ${condition.headerName || ''}`
  }
  const keys = {
    from: 'fieldFrom',
    fromName: 'fieldFromName',
    to: 'fieldTo',
    subject: 'fieldSubject',
    text: 'fieldText',
    aiCategory: 'fieldAiCategory'
  }
  return t(keys[condition.field] || 'fieldSubject')
}

function opLabel(condition) {
  const keys = {
    contains: 'opContains',
    equals: 'opEquals',
    startsWith: 'opStartsWith',
    endsWith: 'opEndsWith',
    exists: 'opExists'
  }
  return t(keys[condition.op] || 'opContains')
}

function actionLabel(action) {
  if (action.type === 'forward') {
    return `${t('forward')} ${action.value || ''}`
  }
  if (action.type === 'delete') {
    return t('delete')
  }
  if (action.type === 'archive') {
    return t('archive')
  }
  return t('markAsRead')
}

function ruleSummary(rule) {
  const join = rule.matchType === 'any' ? ' / ' : ' + '
  const conditions = (rule.conditions || [])
      .map(condition => {
        const value = condition.field === 'aiCategory'
            ? categoryLabel(condition.value)
            : (condition.value || '')
        return `${fieldLabel(condition)} ${opLabel(condition)}${condition.op === 'exists' ? '' : ' ' + value}`
      })
      .join(join)
  const actions = (rule.actions || []).map(actionLabel).join(' + ')
  return `${conditions} → ${actions}`
}

async function loadOutbox() {
  try {
    const list = await outboxList({ size: 20 })
    outboxJobs.value = Array.isArray(list) ? list : []
  } catch (e) {
    console.error(e)
  }
}

function outboxStatusLabel(status) {
  const keys = {
    pending: 'outboxPending',
    sending: 'outboxSending',
    sent: 'outboxSent',
    failed: 'outboxFailed'
  }
  return t(keys[status] || 'outboxPending')
}

function outboxTagType(status) {
  if (status === 'sent') return 'success'
  if (status === 'failed') return 'danger'
  if (status === 'sending') return 'info'
  return 'warning'
}

function outboxSummary(job) {
  const to = Array.isArray(job.recipient) ? job.recipient.join(', ') : ''
  return `${to} · ${job.scheduledAt} · ${job.attempts || 0}/${job.maxAttempts || 3}`
}

function cancelOutbox(job) {
  ElMessageBox.confirm(t('delConfirm', { msg: job.subject || t('noSubject') }), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    type: 'warning'
  }).then(async () => {
    await outboxDelete(job.outboxId)
    await loadOutbox()
  }).catch(() => {
  })
}

async function retryOutbox(job) {
  try {
    await outboxRetry(job.outboxId)
    await loadOutbox()
  } catch (e) {
    ElMessage({ message: e?.message || t('saveFailMsg'), type: 'error', plain: true })
  }
}

defineOptions({
  name: 'setting'
})

async function copyEmail() {
  try {
    await navigator.clipboard.writeText(userStore.user.email)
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

function showSetName() {
  accountName.value = userStore.user.name
  setNameShow.value = true
}

function setName() {
  if (!accountName.value) {
    ElMessage({
      message: t('emptyUserNameMsg'),
      type: 'error',
      plain: true,
    })
    return;
  }

  setNameShow.value = false
  const name = accountName.value

  if (name === userStore.user.name) {
    return
  }

  const previousName = userStore.user.name
  userStore.user.name = name

  accountSetName(userStore.user.account.accountId, name).then(() => {
    ElMessage({
      message: t('saveSuccessMsg'),
      type: 'success',
      plain: true,
    })

    accountStore.changeUserAccountName = name
  }).catch(() => {
    userStore.user.name = previousName
  })
}

function changeLang(lang) {
  let setting = {}
  try {
    setting = JSON.parse(localStorage.getItem('setting') || '{}')
  } catch (e) {
    setting = {}
  }
  localStorage.setItem('setting', JSON.stringify({ ...setting, lang }))
  window.location.reload()
}

const pwdShow = ref(false)
const form = reactive({
  password: '',
  newPwd: '',
})

function resetPwdForm() {
  form.password = ''
  form.newPwd = ''
}

const deleteConfirm = () => {
  ElMessageBox.confirm(t('delAccountConfirm'), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    type: 'warning'
  }).then(() => {
    userDelete().then(() => {
      localStorage.removeItem('token');
      router.replace('/login');
      ElMessage({
        message: t('delSuccessMsg'),
        type: 'success',
        plain: true,
      })
    })
  })
}

function submitPwd() {
  if (setPwdLoading.value) return

  if (!form.password) {
    ElMessage({
      message: t('emptyPwdMsg'),
      type: 'error',
      plain: true,
    })
    return
  }

  if (form.password.length < 6) {
    ElMessage({
      message: t('pwdLengthMsg'),
      type: 'error',
      plain: true,
    })
    return
  }

  if (form.password !== form.newPwd) {
    ElMessage({
      message: t('confirmPwdFailMsg'),
      type: 'error',
      plain: true,
    })
    return
  }

  setPwdLoading.value = true
  resetPassword(form.password).then(() => {
    ElMessage({
      message: t('saveSuccessMsg'),
      type: 'success',
      plain: true,
    })
    pwdShow.value = false
    setPwdLoading.value = false
    form.password = ''
    form.newPwd = ''
  }).catch(() => {
    setPwdLoading.value = false
  })
}
</script>

<style scoped lang="scss">
.settings-page {
  height: 100%;
  min-height: 0;
  min-width: 0;
  overflow: hidden;
  background: var(--settings-page-background);
}

.settings-body {
  width: min(100%, 1120px);
  margin: 0 auto;
  padding: 26px 24px 44px;

  @media (max-width: 1023px) {
    width: 100%;
    padding: 18px 16px 34px;
  }
}

.settings-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 18px;

  @media (max-width: 960px) {
    grid-template-columns: minmax(0, 1fr);
  }
}

.setting-card {
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 20px 22px;
  background: var(--surface-card);
  border: 1px solid var(--light-border-color);
  border-radius: 14px;

  &.is-wide {
    grid-column: 1 / -1;
  }

  @media (max-width: 767px) {
    padding: 16px;
  }
}

.card-head {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 16px;

  .card-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 30px;
    height: 30px;
    flex-shrink: 0;
    border-radius: 9px;
    background: var(--el-color-primary-light-9);
    color: var(--el-color-primary);
  }

  .card-title {
    margin: 0;
    color: var(--el-text-color-primary);
    font-size: 15px;
    font-weight: 600;
    letter-spacing: -0.01em;
  }

  .card-actions {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    margin-left: auto;
    flex-shrink: 0;
  }
}

.card-desc {
  margin: -8px 0 12px;
  color: var(--secondary-text-color);
  font-size: 12.5px;
  line-height: 1.5;
}

.card-rows {
  display: flex;
  flex-direction: column;
}

.setting-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 16px;
  padding: 13px 0;
  border-top: 1px solid var(--el-border-color-lighter);

  &:first-child {
    padding-top: 0;
    border-top: 0;
  }

  &:last-child {
    padding-bottom: 0;
  }

  .row-label {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;

    .row-title {
      color: var(--el-text-color-primary);
      font-size: 13.5px;
      font-weight: 500;
    }

    .row-desc {
      color: var(--secondary-text-color);
      font-size: 12.5px;
      font-weight: 400;
      line-height: 1.45;
    }
  }

  .row-value {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    min-width: 0;

    .setting-desc {
      color: var(--secondary-text-color);
      font-size: 12.5px;
      line-height: 1.45;
      text-align: right;
    }
  }

  &.row-align-top {
    align-items: start;

    .row-label {
      padding-top: 5px;
    }
  }

  @media (max-width: 640px) {
    grid-template-columns: minmax(0, 1fr);
    row-gap: 8px;

    .row-value {
      align-items: flex-start;
      justify-content: flex-start;
    }

    .row-value .setting-desc {
      text-align: left;
    }
  }
}

.account-summary {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 14px;
  padding: 12px 14px;
  border-radius: 12px;
  background: var(--el-fill-color-lighter);
}

.account-avatar {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 42px;
  height: 42px;
  flex-shrink: 0;
  border-radius: 50%;
  background: linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%);
  color: #ffffff;
  font-size: 16px;
  font-weight: 600;
  line-height: 1;
}

.account-meta {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.account-name-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  flex-wrap: wrap;

  .account-name-input {
    width: min(180px, 100%);
  }
}

.account-name {
  overflow: hidden;
  color: var(--el-text-color-primary);
  font-size: 14px;
  font-weight: 600;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.account-email {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  max-width: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--secondary-text-color);
  font-family: inherit;
  font-size: 12.5px;
  cursor: pointer;
  transition: color 0.15s ease;

  span {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .copy-icon {
    width: 13px;
    height: 13px;
    flex-shrink: 0;
  }

  &:hover {
    color: var(--el-color-primary);
  }
}

.text-btn {
  padding: 0;
  border: 0;
  background: none;
  color: var(--el-color-primary);
  font-family: inherit;
  font-size: 13px;
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;

  &:hover {
    text-decoration: underline;
  }
}

.language-select {
  width: 140px;
  max-width: 100%;
}

.theme-row {
  grid-template-columns: minmax(90px, 1fr) minmax(0, 376px);

  .row-value {
    width: 100%;
  }

  @media (max-width: 640px) {
    grid-template-columns: minmax(0, 1fr);
  }
}

.undo-select {
  width: 120px;
}

.signature-body {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.signature-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;

  .setting-desc {
    color: var(--secondary-text-color);
    font-size: 12.5px;
    line-height: 1.45;
  }
}

.item-list {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
}

.item-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 11px 0;
  border-top: 1px solid var(--el-border-color-lighter);

  &:first-child {
    padding-top: 0;
    border-top: 0;
  }

  .item-info {
    flex: 1;
    min-width: 0;
  }

  .item-name {
    overflow: hidden;
    color: var(--el-text-color-primary);
    font-size: 13.5px;
    font-weight: 550;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .item-desc {
    margin-top: 2px;
    overflow: hidden;
    color: var(--secondary-text-color);
    font-size: 12px;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .item-actions {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-shrink: 0;
  }
}

.empty-state {
  padding: 18px 12px;
  border: 1px dashed var(--light-border-color);
  border-radius: 10px;
  color: var(--secondary-text-color);
  font-size: 13px;
  text-align: center;
}

.danger-card {
  border-color: rgba(239, 68, 68, 0.28);

  .danger-body {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 18px;
    flex-wrap: wrap;
  }

  .danger-title {
    display: flex;
    align-items: center;
    gap: 7px;
    margin: 0 0 5px;
    color: #ef4444;
    font-size: 15px;
    font-weight: 600;
  }

  .danger-desc {
    margin: 0;
    max-width: 640px;
    color: var(--regular-text-color);
    font-size: 13px;
    line-height: 1.5;
  }
}

.pwd-form {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.rule-form {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.rule-form-row {
  display: flex;
  align-items: center;
  gap: 12px;
}

.rule-form-label {
  flex: none;
  width: 80px;
  color: var(--regular-text-color);
  font-size: 13px;
}

.rule-form-block {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.rule-line {
  display: flex;
  align-items: center;
  gap: 8px;
}

.rule-field {
  width: 120px;
}

.rule-header {
  width: 130px;
}

.rule-op {
  width: 110px;
}

.rule-value {
  flex: 1;
}

.rule-hint {
  color: var(--regular-text-color);
  font-size: 12px;
}

@media (max-width: 720px) {
  :global(.setting-dialog) {
    width: calc(100vw - 32px) !important;
  }
}

@media (max-width: 640px) {
  .rule-line {
    flex-wrap: wrap;

    .rule-field,
    .rule-op {
      width: calc(50% - 4px);
    }

    .rule-header {
      width: 100%;
    }

    .rule-value {
      flex: 1 1 100%;
    }
  }
}
</style>
