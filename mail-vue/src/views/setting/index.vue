<template>
  <div class="settings-page">
    <el-scrollbar height="100%">
      <div class="box">
        <section class="setting-card">
          <div class="card-title">{{ $t('profile') }}</div>
          <div class="card-rows">
            <div class="setting-row">
              <div class="row-label">{{ $t('username') }}</div>
              <div class="row-value">
                <div v-if="setNameShow" class="edit-name-input">
                  <el-input v-model="accountName" size="default" @keyup.enter="setName" />
                  <el-button type="primary" size="small" @click="setName">{{ $t('save') }}</el-button>
                  <el-button size="small" @click="setNameShow = false">{{ $t('cancel') }}</el-button>
                </div>
                <div v-else class="user-name">
                  <span class="name-text">{{ userStore.user.name }}</span>
                  <button type="button" class="link-btn" @click="showSetName">{{ $t('change') }}</button>
                </div>
              </div>
            </div>

            <div class="setting-row">
              <div class="row-label">{{ $t('emailAccount') }}</div>
              <div class="row-value">
                <button type="button" class="email-copy-btn" :title="$t('copyAddress')" @click="copyEmail">
                  <span>{{ userStore.user.email }}</span>
                </button>
              </div>
            </div>

            <div class="setting-row">
              <div class="row-label">{{ $t('password') }}</div>
              <div class="row-value">
                <el-button type="primary" plain @click="pwdShow = true">{{ $t('changePwdBtn') }}</el-button>
              </div>
            </div>
          </div>
        </section>

        <section class="setting-card">
          <div class="card-title">{{ $t('themeStyle') }} &amp; {{ $t('language') }}</div>
          <div class="card-rows">
            <div class="setting-row">
              <div class="row-label">{{ $t('preferredLanguage') }}</div>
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

            <div class="setting-row row-align-top">
              <div class="row-label" id="theme-label">{{ $t('themeStyle') }}</div>
              <div class="row-value">
                <ThemeSelector />
              </div>
            </div>

            <div class="setting-row">
              <div class="row-label">{{ $t('noticeTitle') }}</div>
              <div class="row-value">
                <el-button @click="uiStore.showNotice()">{{ $t('viewNotice') }}</el-button>
              </div>
            </div>
          </div>
        </section>

        <section class="setting-card">
          <div class="card-title">{{ $t('signature') }} &amp; {{ $t('desktopNotify') }}</div>
          <div class="card-rows">
            <div class="setting-row row-align-top">
              <div class="row-label">{{ $t('signatureGlobal') }}</div>
              <div class="row-value signature-value">
                <el-input
                  v-model="signatureText"
                  type="textarea"
                  :rows="5"
                  maxlength="3000"
                  :placeholder="$t('signaturePlaceholder')"
                />
                <div class="signature-actions">
                  <span class="signature-desc">{{ $t('signatureGlobalDesc') }}</span>
                  <el-button type="primary" size="small" :loading="signatureLoading" @click="saveSignature">
                    {{ $t('save') }}
                  </el-button>
                </div>
              </div>
            </div>

            <div class="setting-row">
              <div class="row-label">{{ $t('desktopNotify') }}</div>
              <div class="row-value inline-value">
                <el-switch :model-value="notifyOn" @change="toggleNotify" />
                <span class="setting-desc">{{ $t('desktopNotifyDesc') }}</span>
              </div>
            </div>

            <div class="setting-row">
              <div class="row-label">{{ $t('undoSendSetting') }}</div>
              <div class="row-value inline-value">
                <el-select v-model="undoSecondsValue" style="width: 110px" @change="saveUndoSeconds">
                  <el-option :label="$t('undoDisabled')" :value="0" />
                  <el-option v-for="item in undoOptions" :key="item" :label="`${item} ${$t('seconds')}`" :value="item" />
                </el-select>
                <span class="setting-desc">{{ $t('undoSendSettingDesc') }}</span>
              </div>
            </div>
          </div>
        </section>

        <section class="setting-card rule-card">
          <div class="card-title rule-title">
            <span>{{ $t('mailRules') }}</span>
            <el-button type="primary" plain size="small" @click="openRule()">{{ $t('addRule') }}</el-button>
          </div>
          <p class="rule-desc">{{ $t('mailRulesDesc') }}</p>

          <div class="rule-list" v-if="rules.length">
            <div class="rule-item" v-for="rule in rules" :key="rule.ruleId">
              <div class="rule-info">
                <div class="rule-name">{{ rule.name || $t('untitledRule') }}</div>
                <div class="rule-summary">{{ ruleSummary(rule) }}</div>
              </div>
              <el-switch :model-value="rule.enabled === 1" @change="toggleRule(rule, $event)" />
              <el-button link type="primary" @click="openRule(rule)">{{ $t('change') }}</el-button>
              <el-button link type="danger" @click="removeRule(rule)">{{ $t('delete') }}</el-button>
            </div>
          </div>
          <div class="rule-empty" v-else>{{ $t('noRules') }}</div>
        </section>

        <section class="setting-card outbox-card">
          <div class="card-title rule-title">
            <span>{{ $t('outbox') }}</span>
            <el-button size="small" plain @click="loadOutbox">{{ $t('refresh') }}</el-button>
          </div>
          <div class="rule-list" v-if="outboxJobs.length">
            <div class="rule-item" v-for="job in outboxJobs" :key="job.outboxId">
              <div class="rule-info">
                <div class="rule-name">{{ job.subject || $t('noSubject') }}</div>
                <div class="rule-summary">{{ outboxSummary(job) }}</div>
              </div>
              <el-tag size="small" :type="outboxTagType(job.status)">{{ outboxStatusLabel(job.status) }}</el-tag>
              <el-button v-if="job.status === 'pending' || job.status === 'failed'" link type="danger" @click="cancelOutbox(job)">{{ $t('cancel') }}</el-button>
              <el-button v-if="job.status === 'failed'" link type="primary" @click="retryOutbox(job)">{{ $t('retry') }}</el-button>
            </div>
          </div>
          <div class="rule-empty" v-else>{{ $t('noOutbox') }}</div>
        </section>

        <section class="setting-card danger-card" v-perm="'my:delete'">
          <div class="card-title danger-title">{{ $t('deleteUser') }}</div>
          <div class="danger-body">
            <p class="danger-desc">{{ $t('delAccountMsg') }}</p>
            <el-button type="danger" plain @click="deleteConfirm">{{ $t('deleteUserBtn') }}</el-button>
          </div>
        </section>

        <el-dialog v-model="ruleShow" :title="ruleForm.ruleId ? $t('editRule') : $t('addRule')" width="680">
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
                <el-select v-model="item.field" class="rule-field">
                  <el-option v-for="field in ruleFields" :key="field.value" :value="field.value" :label="field.label" />
                </el-select>
                <el-input v-if="item.field === 'header'" v-model="item.headerName" class="rule-header" :placeholder="$t('headerName')" />
                <el-select v-model="item.op" class="rule-op">
                  <el-option v-for="op in ruleOps" :key="op.value" :value="op.value" :label="op.label" />
                </el-select>
                <el-input v-if="item.op !== 'exists'" v-model="item.value" class="rule-value" :placeholder="$t('ruleValue')" />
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

        <el-dialog v-model="pwdShow" :title="$t('changePassword')" width="360">
          <div class="update-pwd">
            <el-input type="password" show-password :placeholder="$t('newPassword')" v-model="form.password" autocomplete="off" @keyup.enter="submitPwd"/>
            <el-input type="password" show-password :placeholder="$t('confirmPassword')" v-model="form.newPwd" autocomplete="off" @keyup.enter="submitPwd"/>
            <el-button type="primary" :loading="setPwdLoading" @click="submitPwd">{{ $t('save') }}</el-button>
          </div>
        </el-dialog>
      </div>
    </el-scrollbar>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref, watch, defineOptions } from 'vue'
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
  { value: 'header', label: t('fieldHeader') }
])

const ruleOps = computed(() => [
  { value: 'contains', label: t('opContains') },
  { value: 'equals', label: t('opEquals') },
  { value: 'startsWith', label: t('opStartsWith') },
  { value: 'endsWith', label: t('opEndsWith') },
  { value: 'exists', label: t('opExists') }
])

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
    text: 'fieldText'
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
  return t('markAsRead')
}

function ruleSummary(rule) {
  const join = rule.matchType === 'any' ? ' / ' : ' + '
  const conditions = (rule.conditions || [])
      .map(condition => `${fieldLabel(condition)} ${opLabel(condition)}${condition.op === 'exists' ? '' : ' ' + (condition.value || '')}`)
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
  let name = accountName.value

  if (name === userStore.user.name) {
    return
  }

  userStore.user.name = accountName.value

  accountSetName(userStore.user.account.accountId, name).then(() => {
    ElMessage({
      message: t('saveSuccessMsg'),
      type: 'success',
      plain: true,
    })

    accountStore.changeUserAccountName = name
  }).catch(() => {
    userStore.user.name = name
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

.box {
  width: 80%;
  margin: 0 auto;
  padding: 28px 0 40px;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-items: start;
  gap: 18px;

  @media (max-width: 1120px) {
    grid-template-columns: 1fr;
  }

  @media (max-width: 1023px) {
    width: 100%;
    padding: 18px 16px 32px;
  }
}

.danger-card {
  grid-column: 1 / -1;
}

.setting-card {
  background: var(--surface-card);
  border: 1px solid var(--light-border-color);
  border-radius: 14px;
  padding: 20px 22px;

  @media (max-width: 767px) {
    padding: 16px;
  }

  .card-title {
    font-size: 15px;
    font-weight: 600;
    color: var(--el-text-color-primary);
    margin-bottom: 16px;
  }

  .card-rows {
    display: flex;
    flex-direction: column;
  }

  .setting-row {
    display: grid;
    grid-template-columns: 140px minmax(0, 1fr);
    align-items: center;
    column-gap: 24px;
    padding: 14px 0;
    border-top: 1px solid var(--el-border-color-lighter);
    font-size: 14px;

    &:first-child {
      border-top: 0;
      padding-top: 4px;
    }

    &:last-child {
      padding-bottom: 2px;
    }

    &.row-align-top {
      align-items: start;

      .row-label {
        padding-top: 6px;
      }
    }

    @media (max-width: 640px) {
      grid-template-columns: 1fr;
      row-gap: 8px;
    }
  }

  .row-label {
    color: var(--regular-text-color);
    font-weight: 500;
    font-size: 13.5px;
  }

  .row-value {
    min-width: 0;
    color: var(--el-text-color-primary);

    &.signature-value {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    &.inline-value {
      display: flex;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
    }

    .signature-actions {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }

    .signature-desc,
    .setting-desc {
      font-size: 12.5px;
      color: var(--secondary-text-color);
      font-weight: 400;
    }
  }
}

.user-name {
  display: inline-flex;
  align-items: center;
  gap: 12px;
  max-width: 100%;

  .name-text {
    font-weight: 500;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
}

.link-btn {
  color: var(--el-color-primary);
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;

  &:hover {
    text-decoration: underline;
  }
}

.edit-name-input {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;

  .el-input {
    width: min(220px, 100%);
  }
}

.email-copy-btn {
  padding: 0;
  font-size: 14px;
  color: var(--el-text-color-primary);
  cursor: pointer;
  transition: color 0.15s ease;

  &:hover {
    color: var(--el-color-primary);
  }
}

.language-select {
  width: 140px;
  max-width: 100%;
}

.danger-card {
  border-color: rgba(239, 68, 68, 0.24);

  .danger-title {
    color: #ef4444;
    margin-bottom: 10px;
  }

  .danger-body {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    flex-wrap: wrap;
  }

  .danger-desc {
    color: var(--regular-text-color);
    font-size: 13.5px;
    margin: 0;
  }
}

.rule-card {
  grid-column: 1 / -1;
}

.outbox-card {
  grid-column: 1 / -1;
}

.rule-title {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 6px;
}

.rule-desc {
  margin: 0 0 12px;
  color: var(--regular-text-color);
  font-size: 13px;
}

.rule-list {
  display: flex;
  flex-direction: column;
}

.rule-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 0;
  border-top: 1px solid var(--el-border-color-lighter);

  &:first-child {
    border-top: 0;
  }
}

.rule-info {
  flex: 1;
  min-width: 0;
}

.rule-name {
  font-size: 14px;
  font-weight: 500;
}

.rule-summary {
  margin-top: 2px;
  overflow: hidden;
  color: var(--regular-text-color);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.rule-empty {
  color: var(--regular-text-color);
  font-size: 13px;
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

.update-pwd {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
</style>
