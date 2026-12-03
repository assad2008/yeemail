<template>
  <div class="account-box">
    <div class="head-opt">
      <div class="head-title">
        <span>{{ $t('account') }}</span>
        <span class="count-pill" v-if="totalMailboxCount">{{ totalMailboxCount }}</span>
      </div>
      <div class="head-actions">
        <el-tooltip v-if="canAddAccount" :content="$t('addAccount')" placement="bottom" :show-after="400">
          <button type="button" class="icon-btn icon-btn-primary" @click="add" :aria-label="$t('addAccount')">
            <Icon icon="ion:add-outline" width="18" height="18" />
          </button>
        </el-tooltip>
        <el-tooltip :content="$t('refresh')" placement="bottom" :show-after="400">
          <button type="button" class="icon-btn" :class="{ 'is-spinning': loading }" @click="refresh" :aria-label="$t('refresh')">
            <Icon icon="ion:reload" width="15" height="15" />
          </button>
        </el-tooltip>
      </div>
    </div>

    <el-scrollbar class="scrollbar" ref="scrollbarRef">
      <div class="account-list" v-infinite-scroll="getAccountList" :infinite-scroll-distance="600" :infinite-scroll-immediate="false">
        <div class="group-head">
          <span class="group-title">{{ $t('myMailboxes') }}</span>
          <span class="count-pill is-subtle" v-if="accounts.length">{{ accounts.length }}</span>
        </div>
        <div
          class="item account-item"
          :class="[itemBg(item.accountId), { 'is-all-receive': item.allReceive }]"
          v-for="item in accounts"
          :key="item.accountId"
          @click="changeAccount(item); $emit('select-mailbox')"
        >
          <div class="account-main">
            <el-tooltip
              :content="item.allReceive ? $t('allReceiveOn') : $t('allReceiveOff')"
              placement="top"
              :show-after="400"
            >
              <button
                type="button"
                class="account-icon"
                :class="{ 'is-all': item.allReceive }"
                @click.stop="setAllReceive(item)"
                :aria-label="item.allReceive ? $t('allReceiveOn') : $t('allReceiveOff')"
              >
                <svg v-if="item.allReceive" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" width="15" height="15">
                  <path d="M22 12h-6l-2 3h-4l-2-3H2" />
                  <path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" />
                </svg>
                <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="15" height="15">
                  <rect x="2" y="4" width="20" height="16" rx="2.5" />
                  <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
                </svg>
              </button>
            </el-tooltip>

            <div class="account-meta" :title="item.email">
              <div class="account-top">
                <span class="account-local">{{ splitEmail(item.email).local }}</span>
                <span v-if="defaultInboxAccountId === item.accountId" class="default-inbox-tag" :title="$t('defaultInbox')">{{ $t('default') }}</span>
                <span class="all-receive-tag" v-if="item.allReceive">{{ $t('allReceive') }}</span>
                <span class="account-unread" v-if="unreadOf(item)">{{ unreadOf(item) > 99 ? '99+' : unreadOf(item) }}</span>
              </div>
              <div class="account-domain" v-if="splitEmail(item.email).domain || totalOf(item) !== null">
                <span class="meta-text" v-if="splitEmail(item.email).domain">@{{ splitEmail(item.email).domain }}</span>
                <span class="mail-total" v-if="totalOf(item) !== null">{{ $t('emailTotalShort', { total: totalOf(item) }) }}</span>
              </div>
            </div>

            <div class="account-opt" @click.stop>
              <el-tooltip :content="$t('copyAddress')" placement="top" :show-after="400">
                <button type="button" class="mini-btn copy-btn" @click.stop="copyAccount(item.email)" :aria-label="$t('copy')">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="13.5" height="13.5">
                    <rect x="9" y="9" width="12" height="12" rx="2.5" />
                    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                  </svg>
                </button>
              </el-tooltip>

              <el-dropdown trigger="click">
                <button type="button" class="mini-btn" :aria-label="$t('moreActions')">
                  <svg viewBox="0 0 24 24" fill="currentColor" width="15" height="15">
                    <circle cx="5" cy="12" r="1.6" />
                    <circle cx="12" cy="12" r="1.6" />
                    <circle cx="19" cy="12" r="1.6" />
                  </svg>
                </button>
                <template #dropdown>
                  <el-dropdown-menu>
                    <el-dropdown-item :disabled="savingDefaultInbox || defaultInboxAccountId === item.accountId"
                                      @click="saveDefaultInbox(item.accountId)">{{ $t('setDefaultInbox') }}</el-dropdown-item>
                    <el-dropdown-item v-if="hasPerm('email:send')" @click="openSetName(item)">{{ $t('rename') }}</el-dropdown-item>
                    <el-dropdown-item v-if="canManageMailbox(item)" @click="openSignature(item)">{{ $t('setSignature') }}</el-dropdown-item>
                    <el-dropdown-item v-if="canManageMailbox(item)" @click="setAsTop(item)">{{ $t('pin') }}</el-dropdown-item>
                    <el-dropdown-item v-if="item.accountId !== userStore.user.account.accountId && hasPerm('account:delete')"
                                      divided
                                      @click="remove(item)">{{ $t('delete') }}
                    </el-dropdown-item>
                  </el-dropdown-menu>
                </template>
              </el-dropdown>
            </div>
          </div>
        </div>

        <!-- Initial Loading Skeleton -->
        <template v-if="loading">
          <el-skeleton v-for="i in skeletonRows" :key="i" animated>
            <template #template>
              <div class="item skeleton-item">
                <div class="skeleton-main">
                  <el-skeleton-item variant="rect" style="width: 28px; height: 28px; border-radius: 8px; flex-shrink: 0" />
                  <div class="skeleton-lines">
                    <el-skeleton-item variant="text" style="width: 52%; height: 13px" />
                    <el-skeleton-item variant="text" style="width: 78%; height: 11px" />
                  </div>
                </div>
              </div>
            </template>
          </el-skeleton>
        </template>

        <!-- Follow Loading Skeleton -->
        <template v-if="followLoading">
          <el-skeleton animated>
            <template #template>
              <div class="item skeleton-item">
                <div class="skeleton-main">
                  <el-skeleton-item variant="rect" style="width: 28px; height: 28px; border-radius: 8px; flex-shrink: 0" />
                  <div class="skeleton-lines">
                    <el-skeleton-item variant="text" style="width: 50%; height: 13px" />
                    <el-skeleton-item variant="text" style="width: 74%; height: 11px" />
                  </div>
                </div>
              </div>
            </template>
          </el-skeleton>
        </template>

        <div class="empty" v-if="noLoading && accounts.length === 0">
          <el-empty :image-size="72" :description="$t('noMessagesFound')"/>
        </div>
      </div>

      <!-- 代收聚合：每个来源底层是一条 kind = 1 的账号记录，点击即按该账号筛选收件箱 -->
      <div class="forward-list">
        <div class="group-head">
          <span class="group-title">{{ $t('forwardSources') }}</span>
          <span class="count-pill is-subtle" v-if="forwardSources.length">{{ forwardSources.length }}</span>
          <span class="group-actions">
            <el-tooltip v-if="hasPerm('account:add')" :content="$t('addForwardSource')" placement="bottom" :show-after="400">
              <button type="button" class="icon-btn icon-btn-primary is-sm" @click="openAddForward" :aria-label="$t('addForwardSource')">
                <Icon icon="ion:add-outline" width="15" height="15" />
              </button>
            </el-tooltip>
          </span>
        </div>

        <div
          class="item forward-item"
          :class="itemBg(item.accountId)"
          v-for="item in forwardSources"
          :key="'forward-' + item.sourceId"
          @click="changeForwardSource(item); $emit('select-mailbox')"
        >
          <div class="forward-main">
            <span class="provider-icon" :style="{ '--provider-color': item.color || providerMeta(item.provider).color }">
              <Icon :icon="providerMeta(item.provider).icon" width="17" height="17" />
            </span>
            <div class="forward-meta">
              <div class="forward-name">
                <span class="forward-name-text">{{ item.displayName || providerMeta(item.provider).label }}</span>
                <span v-if="defaultInboxAccountId === item.accountId" class="default-inbox-tag" :title="$t('defaultInbox')">{{ $t('default') }}</span>
                <el-tooltip :content="$t('forwardStatus_' + item.status)" placement="top" :show-after="400">
                  <span class="status-dot" :class="'is-' + item.status"></span>
                </el-tooltip>
                <span class="account-unread" v-if="unreadOf(item)">{{ unreadOf(item) > 99 ? '99+' : unreadOf(item) }}</span>
              </div>
              <div class="forward-sub" :title="item.sourceEmail || item.receiveEmail">
                <span class="meta-text">{{ item.sourceEmail || item.receiveEmail }}</span>
                <span class="mail-total" v-if="totalOf(item) !== null">{{ $t('emailTotalShort', { total: totalOf(item) }) }}</span>
              </div>
            </div>
            <div class="forward-opt" @click.stop>
              <el-dropdown trigger="click">
                <button type="button" class="mini-btn" :aria-label="$t('moreActions')">
                  <svg viewBox="0 0 24 24" fill="currentColor" width="15" height="15">
                    <circle cx="5" cy="12" r="1.6" />
                    <circle cx="12" cy="12" r="1.6" />
                    <circle cx="19" cy="12" r="1.6" />
                  </svg>
                </button>
                <template #dropdown>
                  <el-dropdown-menu>
                    <el-dropdown-item :disabled="savingDefaultInbox || defaultInboxAccountId === item.accountId"
                                      @click="saveDefaultInbox(item.accountId)">{{ $t('setDefaultInbox') }}</el-dropdown-item>
                    <el-dropdown-item @click="copyAccount(item.receiveEmail)">{{ $t('copyAddress') }}</el-dropdown-item>
                    <el-dropdown-item v-if="item.status === ForwardSourceStatusEnum.PAUSED"
                                      @click="setForwardStatus(item, ForwardSourceStatusEnum.ACTIVE)">{{ $t('forwardResume') }}</el-dropdown-item>
                    <el-dropdown-item v-else
                                      @click="setForwardStatus(item, ForwardSourceStatusEnum.PAUSED)">{{ $t('forwardPause') }}</el-dropdown-item>
                    <el-dropdown-item v-if="hasPerm('account:add')" @click="openEditForward(item)">{{ $t('forwardSourceSetting') }}</el-dropdown-item>
                    <el-dropdown-item v-if="hasPerm('account:add')" @click="resetForwardAddress(item)">{{ $t('forwardResetAddress') }}</el-dropdown-item>
                    <el-dropdown-item v-if="hasPerm('account:delete')" divided @click="removeForward(item, false)">
                      {{ $t('delete') }}
                    </el-dropdown-item>
                    <el-dropdown-item v-if="hasPerm('account:delete')" @click="removeForward(item, true)">
                      {{ $t('forwardDeleteWithEmails') }}
                    </el-dropdown-item>
                  </el-dropdown-menu>
                </template>
              </el-dropdown>
            </div>
          </div>
        </div>

        <div class="forward-empty" v-if="forwardLoaded && forwardSources.length === 0 && hasPerm('account:add')">
          <button type="button" class="forward-add-btn" @click="openAddForward">
            <Icon icon="ion:add-outline" width="15" height="15" />
            <span>{{ $t('addForwardSourceHint') }}</span>
          </button>
        </div>
      </div>
    </el-scrollbar>

    <forwardSourceDialog v-model="forwardDialogShow" :source="forwardEditing" @created="onForwardChanged" />

    <el-dialog v-model="showAdd" :title="$t('addAccount')" class="account-dialog">
      <div class="container">
        <el-input v-model="addForm.email" ref="addRef" type="text" :placeholder="$t('emailAccount')" autocomplete="off" @keyup.enter="submit">
          <template #append>
            <div class="domain-append" @click.stop="openSelect">
              <el-select
                  ref="mySelect"
                  v-model="addForm.suffix"
                  :placeholder="$t('select')"
                  class="select"
              >
                <el-option
                    v-for="item in domainList"
                    :key="item"
                    :label="item"
                    :value="item"
                />
              </el-select>
              <div class="domain-trigger">
                <span>{{ addForm.suffix }}</span>
                <Icon icon="mingcute:down-small-fill" width="18" height="18"/>
              </div>
            </div>
          </template>
        </el-input>
        <el-button class="btn" type="primary" @click="submit" :loading="addLoading">
          {{ $t('add') }}
        </el-button>
      </div>
      <div
          ref="turnstileContainer"
          :key="turnstileContainerKey"
          class="add-email-turnstile"
          :class="verifyShow ? 'turnstile-show' : 'turnstile-hide'"
          :data-sitekey="settingStore.settings.siteKey"
          data-callback="onTurnstileSuccess"
          data-error-callback="onTurnstileError"
      >
        <span style="font-size: 12px;color: #F56C6C" v-if="botJsError">{{ $t('verifyModuleFailed', {action: $t('add')}) }}</span>
      </div>
    </el-dialog>

    <el-dialog v-model="setNameShow" :title="$t('changeUserName')" class="account-dialog">
      <div class="container">
        <el-input v-model="accountName" type="text" :placeholder="$t('username')" autocomplete="off" @keyup.enter="setName">
        </el-input>
        <el-button class="btn" type="primary" @click="setName" :loading="setNameLoading">
          {{ $t('save') }}
        </el-button>
      </div>
    </el-dialog>

    <el-dialog v-model="signatureShow" :title="$t('signatureAccount')" width="520" class="account-dialog">
      <div class="signature-box">
        <p class="signature-desc">{{ $t('signatureAccountDesc') }}</p>
        <el-input
          v-model="signatureText"
          type="textarea"
          :rows="6"
          maxlength="3000"
          :placeholder="$t('signaturePlaceholder')"
        />
      </div>
      <template #footer>
        <el-button @click="signatureShow = false">{{ $t('cancel') }}</el-button>
        <el-button type="primary" :loading="signatureLoading" @click="saveSignature">{{ $t('save') }}</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { Icon } from "@iconify/vue";
import { computed, nextTick, reactive, ref, watch } from "vue";
import {
  accountList,
  accountAdd,
  accountDelete,
  accountSetName,
  accountSetAllReceive,
  accountSetAsTop,
  accountSetSignature
} from "@/request/account.js";
import { ElMessage } from "element-plus";
import { sleep } from "@/utils/time-utils.js"
import { isEmail } from "@/utils/verify-utils.js";
import { useSettingStore } from "@/store/setting.js";
import { useAccountStore } from "@/store/account.js";
import { useEmailStore } from "@/store/email.js";
import { useUserStore } from "@/store/user.js";
import { setDefaultInbox } from "@/request/my.js";
import { useForwardSourceStore } from "@/store/forward-source.js";
import { hasPerm } from "@/perm/perm.js"
import { useI18n } from "vue-i18n";
import { AccountAllReceiveEnum } from "@/enums/account-enum.js";
import { ForwardSourceStatusEnum, providerMeta } from "@/enums/forward-source-enum.js";
import { forwardSourceDelete, forwardSourceResetAddress, forwardSourceUpdate } from "@/request/forward-source.js";
import forwardSourceDialog from "@/components/forward-source/index.vue";
import { reloadTurnstileScript } from "@/utils/turnstile-script.js";

const { t } = useI18n();
defineEmits(['select-mailbox'])
const userStore = useUserStore();
const primaryAccountId = computed(() => userStore.user.account?.accountId)
const defaultInboxAccountId = computed(() => userStore.user.defaultInboxAccount?.accountId ?? primaryAccountId.value)
const savingDefaultInbox = ref(false)
const accountStore = useAccountStore();
const settingStore = useSettingStore();
const canAddAccount = computed(() => hasPerm('account:add')
  && settingStore.settings.manyEmail === 0
  && settingStore.settings.addEmail === 0)
const emailStore = useEmailStore();
const forwardSourceStore = useForwardSourceStore();
const forwardDialogShow = ref(false)
const forwardEditing = ref(null)
const forwardSources = computed(() => forwardSourceStore.list)
const forwardLoaded = computed(() => forwardSourceStore.loaded)
const showAdd = ref(false)
const addLoading = ref(false);
const domainList = computed(() => settingStore.domainList)
const accounts = reactive([])
const totalMailboxCount = computed(() => accounts.length + forwardSources.value.length)
const noLoading = ref(false)
const loading = ref(false)
const followLoading = ref(false);
const verifyShow = ref(false)
const signatureShow = ref(false)
const signatureText = ref('')
const signatureLoading = ref(false)
const setNameShow = ref(false)
const setNameLoading = ref(false)
const accountName = ref(null)
const addRef = ref({})
const scrollbarRef = ref({})
let account = null
let turnstileId = null
const botJsError = ref(false)
let verifyToken = ''
let verifyErrorCount = 0
let turnstileRecoveryAttempted = false
const turnstileContainer = ref(null)
const turnstileContainerKey = ref(0)
let first = true
const addForm = reactive({
  email: '',
  suffix: settingStore.domainList[0]
})
let skeletonRows = 10
const queryParams = {
  size: 30
}

const mySelect = ref()

if (hasPerm('account:query')) {
  getAccountList()
}

// 代收来源与账号列表相互独立：代收不占用普通账号配额，也不出现在发件人下拉框里。
if (hasPerm('account:query')) {
  forwardSourceStore.refresh().catch(e => console.error(e))
}

function splitEmail(email = '') {
  const idx = email.indexOf('@')
  if (idx === -1) return { local: email, domain: '' }
  return { local: email.slice(0, idx), domain: email.slice(idx + 1) }
}

watch(() => accountStore.changeUserAccountName, (name) => {
  // 置顶会把别的邮箱排到最前，这里按 accountId 找主邮箱，不能再用 accounts[0]。
  const mainId = Number(userStore.user?.account?.accountId)
  const row = accounts.find(item => Number(item.accountId) === mainId)
  if (row) row.name = name
})

watch(() => settingStore.domainList, (list) => {
  if (!addForm.suffix && list.length > 0) {
    addForm.suffix = list[0]
  }
}, { immediate: true })

const openSelect = () => {
  mySelect.value.toggleMenu()
}

async function recoverTurnstile() {
  if (turnstileRecoveryAttempted) return
  turnstileRecoveryAttempted = true
  botJsError.value = false
  verifyToken = ''
  turnstileId = null
  turnstileContainerKey.value++
  try {
    const api = await reloadTurnstileScript()
    await nextTick()
    if (!showAdd.value || !turnstileContainer.value) return
    turnstileId = api.render(turnstileContainer.value)
  } catch (error) {
    botJsError.value = true
    console.warn('Turnstile recovery failed', error)
  } finally {
    turnstileRecoveryAttempted = false
  }
}

window.onTurnstileError = (e) => {
  if (verifyErrorCount >= 4) {
    return
  }
  verifyErrorCount++
  console.warn('人机验加载失败', e)
  setTimeout(() => {
    nextTick(() => {
      if (!turnstileId) {
        turnstileId = window.turnstile.render('.add-email-turnstile')
      } else {
        window.turnstile.reset(turnstileId);
      }
    })
  }, 1500)
};

window.onTurnstileSuccess = (token) => {
  verifyToken = token;
};

function getSkeletonRows() {
  if (accounts.length > 20) return skeletonRows = 20
  if (accounts.length === 0) return skeletonRows = 1
  skeletonRows = accounts.length
}

function setName() {
  if (setNameLoading.value) return
  let name = accountName.value
  if (name === account.name) {
    setNameShow.value = false
    return
  }
  if (!name) {
    ElMessage({
      message: t('emptyUserNameMsg'),
      type: 'error',
      plain: true,
    })
    return;
  }

  setNameLoading.value = true
  accountSetName(account.accountId, name).then(() => {
    account.name = name
    setNameShow.value = false
    if (account.accountId === userStore.user.account.accountId) {
      userStore.user.name = name
    }
    ElMessage({
      message: t('saveSuccessMsg'),
      type: "success",
      plain: true
    })
  }).finally(() => {
    setNameLoading.value = false
  })
}

function openSetName(accountItem) {
  accountName.value = accountItem.name
  account = accountItem
  setNameShow.value = true
}

function unreadOf(item) {
  return Number(emailStore.unreadByAccount?.[item.accountId] || 0)
}

// 邮件数量只出现在「当前选中的那个邮箱」上：数字直接复用收件箱列表的 total。
// 换邮箱、带搜索条件、会话视图、或选中「全部收取」时都取不到同一口径，宁可不出数字。
function totalOf(item) {
  const current = Number(accountStore.currentAccountId)
  if (!current || current !== Number(item.accountId)) return null
  const info = emailStore.inboxTotal
  if (!info || Number(info.accountId) !== current) return null
  // 「全部收取」刚切换过：旧记录属于另一种视图，等新列表回来再显示。
  if (Number(info.allReceive) !== Number(accountStore.currentAccount?.allReceive)) return null
  if (info.filtered) return null
  // 「全部收取」的 total 是所有邮箱之和，挂在单个邮箱上会误导。
  if (Number(info.allReceive) === 1) return null
  return Number(info.total || 0)
}

function openSignature(accountItem) {
  account = accountItem
  signatureText.value = accountItem.signature || ''
  signatureShow.value = true
}

async function saveSignature() {
  if (!account || signatureLoading.value) return
  signatureLoading.value = true
  try {
    const value = await accountSetSignature(account.accountId, signatureText.value)
    account.signature = value || ''
    if (accountStore.currentAccount?.accountId === account.accountId) {
      accountStore.currentAccount.signature = account.signature
    }
    signatureShow.value = false
    ElMessage({ message: t('signatureAccountSaved'), type: 'success', plain: true })
  } finally {
    signatureLoading.value = false
  }
}

function setAllReceive(account) {
  let allReceiveAccount = accounts.find(account => account.allReceive === AccountAllReceiveEnum.ENABLED);
  if (allReceiveAccount && allReceiveAccount.accountId !== account.accountId) allReceiveAccount.allReceive = AccountAllReceiveEnum.DISABLED;
  account.allReceive = account.allReceive === AccountAllReceiveEnum.DISABLED ? AccountAllReceiveEnum.ENABLED : AccountAllReceiveEnum.DISABLED;
  accountSetAllReceive(account.accountId).catch(() => {
    account.allReceive = account.allReceive === AccountAllReceiveEnum.DISABLED ? AccountAllReceiveEnum.ENABLED : AccountAllReceiveEnum.DISABLED;
    if (allReceiveAccount) allReceiveAccount.allReceive = AccountAllReceiveEnum.ENABLED;
  }).then(() => {
    changeAccount(account);
    emailStore.emailScroll?.refreshList();
    emailStore.sendScroll?.refreshList();
  })
}

function canManageMailbox(item) {
  return hasPerm('email:send') || (item.accountId !== primaryAccountId.value && hasPerm('account:delete'))
}

async function saveDefaultInbox(accountId) {
  if (savingDefaultInbox.value || accountId === defaultInboxAccountId.value) return
  savingDefaultInbox.value = true
  try {
    userStore.user.defaultInboxAccount = await setDefaultInbox(accountId === primaryAccountId.value ? 0 : accountId)
    ElMessage({ message: t('defaultInboxSaved'), type: 'success', plain: true })
  } catch (error) {
    console.error(error)
  } finally {
    savingDefaultInbox.value = false
  }
}

function selectAfterRemoval(accountId) {
  const user = userStore.user
  if (user.defaultInboxAccount?.accountId === accountId) user.defaultInboxAccount = null
  if (accountStore.currentAccountId === accountId) {
    changeAccount(user.defaultInboxAccount || user.account)
  }
}

function itemBg(accountId) {
  return accountStore.currentAccountId === accountId ? 'item-choose' : ''
}

function remove(account) {
  ElMessageBox.confirm(t('delConfirm', { msg: account.email }), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    type: 'warning'
  }).then(() => {
    accountDelete(account.accountId).then(() => {
      const index = accounts.findIndex(item => item.accountId === account.accountId);
      accounts.splice(index, 1);
      accountStore.accounts = [...accounts]
      selectAfterRemoval(account.accountId)
      // 邮箱被删掉后它名下的未读不再计入角标，立即重新拉取。
      emailStore.refreshUnread(0)
      if (accounts.length < queryParams.size) {
        getAccountList()
      }
      ElMessage({
        message: t('delSuccessMsg'),
        type: 'success',
        plain: true,
      })
    })
  });
}

function refresh() {
  if (loading.value) {
    return
  }
  loading.value = false
  followLoading.value = false
  noLoading.value = false
  queryParams.accountId = 0
  queryParams.lastSort = null
  getSkeletonRows();
  scrollbarRef.value.setScrollTop(0)
  accounts.splice(0, accounts.length)
  accountStore.accounts = []
  getAccountList()
}

function changeAccount(account) {
  accountStore.currentAccountId = account.accountId
  accountStore.currentAccount = account
  // 切换邮箱时立刻校准未读角标：标题/侧栏的数字不会停留在上一个邮箱的旧值上。
  emailStore.refreshUnread(0)
}

// 代收来源没有 allReceive 概念：固定按该 accountId 过滤，避免误显示其它邮箱的邮件。
function changeForwardSource(item) {
  accountStore.currentAccountId = item.accountId
  accountStore.currentAccount = {
    accountId: item.accountId,
    email: item.receiveEmail,
    name: item.displayName || providerMeta(item.provider).label,
    allReceive: AccountAllReceiveEnum.DISABLED,
    signature: '',
    kind: 1
  }
  emailStore.refreshUnread(0)
}

function openAddForward() {
  forwardEditing.value = null
  forwardDialogShow.value = true
}

function openEditForward(item) {
  forwardEditing.value = item
  forwardDialogShow.value = true
}

function onForwardChanged(source) {
  forwardSourceStore.refresh().catch(e => console.error(e))
  if (source?.accountId && Number(source.accountId) === Number(accountStore.currentAccountId)) {
    changeForwardSource(source)
  }
}

async function setForwardStatus(item, status) {
  try {
    const updated = await forwardSourceUpdate({ sourceId: item.sourceId, status })
    forwardSourceStore.upsert(updated)
    ElMessage({
      message: status === ForwardSourceStatusEnum.PAUSED ? t('forwardPausedMsg') : t('forwardResumedMsg'),
      type: 'success',
      plain: true
    })
  } catch (e) {
    console.error(e)
  }
}

function resetForwardAddress(item) {
  ElMessageBox.confirm(t('forwardResetAddressConfirm'), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    type: 'warning'
  }).then(async () => {
    try {
      const data = await forwardSourceResetAddress(item.sourceId)
      forwardSourceStore.upsert({ ...item, receiveEmail: data.receiveEmail, status: data.status, verifyEmailId: 0 })
      ElMessage({ message: t('forwardAddressChanged'), type: 'success', plain: true })
    } catch (e) {
      console.error(e)
    }
  })
}

function removeForward(item, deleteEmails) {
  const message = deleteEmails
    ? t('forwardDeleteWithEmailsConfirm', { msg: item.displayName || item.receiveEmail })
    : t('forwardDeleteConfirm', { msg: item.displayName || item.receiveEmail })

  ElMessageBox.confirm(message, {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    type: 'warning'
  }).then(async () => {
    try {
      await forwardSourceDelete(item.sourceId, deleteEmails ? 1 : 0)
      forwardSourceStore.removeById(item.sourceId)
      // 来源被删除后这个邮箱不再出现在侧栏：未读角标必须重新拉一次，
      // 否则「保留历史邮件」的那些未读会一直挂在标题和侧栏上。
      emailStore.refreshUnread(0)
      selectAfterRemoval(item.accountId)
      ElMessage({ message: t('delSuccessMsg'), type: 'success', plain: true })
    } catch (e) {
      console.error(e)
    }
  })
}

function add() {
  addForm.suffix = addForm.suffix || settingStore.domainList[0]
  showAdd.value = true
  setTimeout(() => {
    addRef.value.focus()
  }, 100)
}

function setAsTop(item) {
  accountSetAsTop(item.accountId).then(({ sort } = {}) => {
    ElMessage({
      message: t('setSuccess'),
      type: 'success',
      plain: true,
    })

    const index = accounts.findIndex(row => row.accountId === item.accountId)
    if (index > -1) {
      const [row] = accounts.splice(index, 1)
      // 同步服务端下发的 sort，后面的分页游标才能和列表顺序保持一致。
      if (Number.isFinite(Number(sort))) row.sort = Number(sort)
      accounts.unshift(row)
    }
    accountStore.accounts = [...accounts]
  }).catch(e => console.error(e))
}

async function copyAccount(account) {
  try {
    await navigator.clipboard.writeText(account);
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

function getAccountList() {
  if (loading.value || followLoading.value || noLoading.value) return;

  if (accounts.length === 0) {
    loading.value = true
  } else {
    followLoading.value = true
  }

  let start = Date.now();
  const accountId = accounts.length > 0 ? accounts.at(-1).accountId : 0;
  const lastSort = accounts.length > 0 ? accounts.at(-1).sort : null;

  accountList(accountId, queryParams.size, lastSort).then(async list => {
    let end = Date.now();
    let duration = end - start;
    if (duration < 300) {
      await sleep(300 - duration)
    }

    if (list.length < queryParams.size) {
      noLoading.value = true
    }
    const currentId = Number(accountStore.currentAccountId)
    const current = list.find(item => Number(item.accountId) === currentId)
    if (current) {
      accountStore.currentAccount = current
    } else if (!currentId && list.length > 0) {
      changeAccount(list[0])
    }

    accounts.push(...list)
    // 写信窗口按 accountId 反查发件身份（回复代收邮件时切回主账号）。
    accountStore.accounts = [...accounts]

    loading.value = false
    followLoading.value = false
    first = false
  }).catch(() => {
    loading.value = false
    followLoading.value = false
  })
}

function submit() {
  if (addLoading.value) return

  if (!addForm.email) {
    ElMessage({
      message: t('emptyEmailMsg'),
      type: "error",
      plain: true
    })
    return
  }

  if (addForm.email.length < settingStore.settings.minEmailPrefix) {
    ElMessage({
      message: t('minEmailPrefix', { msg: settingStore.settings.minEmailPrefix }),
      type: 'error',
      plain: true,
    })
    return
  }

  if (!isEmail(addForm.email + addForm.suffix)) {
    ElMessage({
      message: t('notEmailMsg'),
      type: "error",
      plain: true
    })
    return
  }

  if (!verifyToken && (settingStore.settings.addEmailVerify === 0 || (settingStore.settings.addEmailVerify === 2 && settingStore.settings.addVerifyOpen))) {
    if (turnstileRecoveryAttempted) return
    if (!verifyShow.value) {
      verifyShow.value = true
      nextTick(() => {
        if (!turnstileId) {
          try {
            turnstileId = window.turnstile.render('.add-email-turnstile')
          } catch (e) {
            botJsError.value = true
            console.log('人机验证js加载失败')
            recoverTurnstile()
          }
        } else {
          window.turnstile.reset('.add-email-turnstile')
        }
      })
    } else if (botJsError.value) {
      recoverTurnstile()
    } else {
      ElMessage({
        message: t('botVerifyMsg'),
        type: "error",
        plain: true
      })
    }
    return;
  }

  addLoading.value = true
  accountAdd(addForm.email + addForm.suffix, verifyToken).then(account => {
    addLoading.value = false
    addForm.email = ''
    accounts.push(account)
    accountStore.accounts = [...accounts]
    verifyToken = ''
    settingStore.settings.addVerifyOpen = account.addVerifyOpen
    ElMessage({
      message: t('addSuccessMsg'),
      type: "success",
      plain: true
    })
    verifyShow.value = false
    showAdd.value = false
    userStore.refreshUserInfo()
  }).catch(res => {
    if (res.code === 400) {
      verifyToken = ''
      if (turnstileId) {
        window.turnstile.reset(turnstileId)
      } else {
        nextTick(() => {
          turnstileId = window.turnstile.render('.add-email-turnstile')
        })
      }
      verifyShow.value = true
    }
    addLoading.value = false
  })
}
</script>

<style scoped lang="scss">
.account-box {
  border-right: 1px solid var(--light-border-color);
  background-color: var(--account-panel-bg);
  height: 100%;
  overflow: hidden;
  display: flex;
  flex-direction: column;

  .head-opt {
    display: flex;
    align-items: center;
    justify-content: space-between;
    height: 44px;
    flex-shrink: 0;
    box-shadow: var(--header-actions-border);
    padding: 0 10px 0 14px;
  }

  .head-title {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    font-size: 13px;
    font-weight: 600;
    color: var(--regular-text-color);
  }

  .count-pill {
    font-size: 11px;
    font-weight: 600;
    line-height: 1;
    padding: 3px 7px;
    border-radius: 999px;
    background: var(--base-fill);
    color: var(--secondary-text-color);
    font-variant-numeric: tabular-nums;

    &.is-subtle {
      font-size: 10.5px;
      padding: 2px 6px;
    }
  }

  .head-actions {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }

  .icon-btn {
    width: 28px;
    height: 28px;
    border-radius: 8px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--regular-text-color);
    cursor: pointer;
    transition: background-color 0.15s ease, color 0.15s ease;

    &.is-sm {
      width: 24px;
      height: 24px;
      border-radius: 7px;
    }

    &:hover {
      background: var(--base-fill);
      color: var(--el-text-color-primary);
    }

    &.icon-btn-primary {
      color: var(--el-color-primary);
      background: var(--el-color-primary-light-9);

      &:hover {
        background: var(--el-color-primary-light-8);
      }
    }

    &.is-spinning svg {
      animation: spin 0.7s linear infinite;
    }
  }

  .scrollbar {
    width: 100%;
    flex: 1;
    min-height: 0;
    overflow: auto;

    .empty {
      display: flex;
      justify-content: center;
      align-items: center;
      padding: 40px 0;
    }
  }

  .account-list {
    padding: 10px 8px 8px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .group-head {
    display: flex;
    align-items: center;
    gap: 6px;
    min-height: 24px;
    padding: 0 4px 2px;

    .group-title {
      font-size: 11.5px;
      font-weight: 600;
      letter-spacing: 0.02em;
      color: var(--secondary-text-color);
      text-transform: uppercase;
    }

    .group-actions {
      margin-left: auto;
      display: inline-flex;
      align-items: center;
    }
  }

  .forward-list {
    padding: 10px 8px 12px;
    display: flex;
    flex-direction: column;
    gap: 6px;
    border-top: 1px solid var(--light-border-color);
    margin-top: 2px;
  }

  .forward-item {
    padding: 9px 10px;

    .forward-main {
      display: flex;
      align-items: center;
      gap: 9px;
      min-width: 0;
    }

    .provider-icon {
      width: 28px;
      height: 28px;
      flex-shrink: 0;
      border-radius: 8px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      color: var(--provider-color, var(--el-color-primary));
      background: color-mix(in srgb, var(--provider-color, var(--el-color-primary)) 14%, transparent);
    }

    .forward-meta {
      flex: 1;
      min-width: 0;
    }

    .forward-name {
      display: flex;
      align-items: center;
      gap: 5px;
      min-width: 0;
      font-size: 13px;
      font-weight: 500;
      line-height: 1.3;
      color: var(--el-text-color-primary);

      .forward-name-text {
        overflow: hidden;
        white-space: nowrap;
        text-overflow: ellipsis;
      }
    }

    .forward-sub {
      margin-top: 2px;
      font-size: 11.5px;
      line-height: 1.3;
      color: var(--secondary-text-color);
      display: flex;
      align-items: baseline;
      min-width: 0;
      white-space: nowrap;

      .meta-text {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
      }
    }

    .forward-opt {
      flex-shrink: 0;
    }
  }

  .status-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    flex-shrink: 0;
    background: var(--el-color-info-light-5);

    &.is-pending {
      background: var(--el-color-warning);
    }

    &.is-active {
      background: var(--el-color-success);
    }

    &.is-paused {
      background: var(--el-text-color-disabled);
    }
  }

  .forward-empty {
    padding: 2px 2px 6px;

    .forward-add-btn {
      width: 100%;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 5px;
      padding: 9px 10px;
      border-radius: 100px;
      border: 1px dashed var(--el-border-color);
      background: transparent;
      color: var(--secondary-text-color);
      font-size: 12px;
      cursor: pointer;
      transition: border-color 0.15s ease, color 0.15s ease;

      &:hover {
        border-color: var(--el-color-primary);
        color: var(--el-color-primary);
      }
    }
  }

  .btn {
    width: 100%;
    margin-top: 14px;
  }

  .signature-box {
    display: flex;
    flex-direction: column;
    gap: 8px;

    .signature-desc {
      margin: 0;
      font-size: 12.5px;
      color: var(--secondary-text-color);
    }
  }

  .account-unread {
    padding: 0 5px;
    min-width: 17px;
    height: 16px;
    border-radius: 8px;
    background: var(--el-color-primary);
    color: #fff;
    font-size: 10.5px;
    font-weight: 600;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    font-variant-numeric: tabular-nums;
  }

  .default-inbox-tag {
    flex-shrink: 0;
    padding: 1px 4px;
    border-radius: 4px;
    font-size: 10px;
    color: var(--el-color-primary);
    background: var(--el-color-primary-light-9);
  }

  /* 侧栏邮件数量：只出现在当前选中的邮箱上，和右侧列表「共 N 封」同一个数字 */
  .mail-total {
    margin-left: 5px;
    flex-shrink: 0;
    font-variant-numeric: tabular-nums;

    &::before {
      content: '·';
      margin-right: 5px;
      opacity: 0.6;
    }
  }

  .item {
    position: relative;
    background-color: var(--surface-card);
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 10px;
    padding: 9px 10px;
    cursor: pointer;
    transition: background-color 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease;

    &:hover {
      border-color: var(--light-border);
      background-color: var(--el-bg-color);
      box-shadow: 0 2px 6px -2px rgba(15, 23, 42, 0.07);
    }
  }

  .account-item {
    .account-main {
      display: flex;
      align-items: center;
      gap: 9px;
      min-width: 0;
    }

    .account-icon {
      width: 28px;
      height: 28px;
      flex-shrink: 0;
      border-radius: 8px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      background: var(--base-fill);
      color: var(--regular-text-color);
      cursor: pointer;
      transition: background-color 0.15s ease, color 0.15s ease, transform 0.15s ease;

      &:hover {
        background: var(--el-color-primary-light-9);
        color: var(--el-color-primary);
      }

      &:active {
        transform: scale(0.95);
      }

      &.is-all {
        background: var(--el-color-primary);
        color: #fff;

        &:hover {
          background: var(--el-color-primary-dark-2);
          color: #fff;
        }
      }
    }

    .account-meta {
      flex: 1;
      min-width: 0;
    }

    .account-top {
      display: flex;
      align-items: center;
      gap: 5px;
      min-width: 0;
      line-height: 1.3;
    }

    .account-local {
      font-size: 13px;
      font-weight: 500;
      color: var(--el-text-color-primary);
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }

    .all-receive-tag {
      flex-shrink: 0;
      font-size: 10px;
      font-weight: 600;
      line-height: 1;
      padding: 2px 5px;
      border-radius: 4px;
      background: var(--el-color-primary-light-9);
      color: var(--el-color-primary);
    }

    .account-domain {
      margin-top: 2px;
      font-size: 11.5px;
      line-height: 1.3;
      color: var(--secondary-text-color);
      display: flex;
      align-items: baseline;
      min-width: 0;
      white-space: nowrap;

      .meta-text {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
      }
    }

    .account-opt {
      display: inline-flex;
      align-items: center;
      gap: 1px;
      flex-shrink: 0;
    }

    @media (hover: hover) {
      .copy-btn {
        opacity: 0.55;
      }

      &:hover .copy-btn {
        opacity: 1;
      }
    }
  }

  .skeleton-item {
    cursor: default;

    &:hover {
      border-color: var(--el-border-color-lighter);
      background-color: var(--surface-card);
      box-shadow: none;
    }

    .skeleton-main {
      display: flex;
      align-items: center;
      gap: 9px;
    }

    .skeleton-lines {
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
  }

  .item-choose {
    background: var(--choose-account-background);
    border-color: var(--choose-account-border);

    &::before {
      content: "";
      position: absolute;
      left: 0;
      top: 10px;
      bottom: 10px;
      width: 3px;
      border-radius: 0 3px 3px 0;
      background: var(--el-color-primary);
    }

    &:hover {
      background: var(--choose-account-background);
      border-color: var(--choose-account-border);
      box-shadow: none;
    }

    .account-icon:not(.is-all) {
      background: var(--el-color-primary-light-8);
      color: var(--el-color-primary);
    }

    .account-local,
    .forward-name {
      font-weight: 600;
      color: var(--el-color-primary);
    }

    .copy-btn {
      opacity: 1;
    }
  }

  .mini-btn {
    width: 24px;
    height: 24px;
    border-radius: 6px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--secondary-text-color);
    cursor: pointer;
    transition: background-color 0.15s ease, color 0.15s ease, opacity 0.15s ease;

    &:hover {
      background: var(--base-fill);
      color: var(--el-text-color-primary);
    }

    &.is-disabled {
      opacity: 0.35;
      cursor: default;

      &:hover {
        background: transparent;
        color: var(--secondary-text-color);
      }
    }
  }
}

@keyframes spin {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}

.domain-append {
  position: relative;
  cursor: pointer;
  padding: 0 10px;
}

.domain-trigger {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  font-size: 13.5px;
}

:deep(.el-input-group__append) {
  padding: 0 !important;
  background: var(--el-bg-color);
}

// 只作用于侧栏自己的小弹窗（添加邮箱 / 改名 / 签名），必须带 .account-dialog：
// el-dialog 默认不 teleport，这里的 :deep() 会命中面板内所有后代弹窗，
// 之前写成 :deep(.el-dialog) 会把「添加代收」向导的宽度也一起锁死。
:deep(.account-dialog.el-dialog) {
  width: 600px !important;
  @media (max-width: 640px) {
    width: calc(100% - 40px) !important;
    margin-right: 20px !important;
    margin-left: 20px !important;
  }
}

.select {
  position: absolute;
  inset: 0;
  width: 100%;
  opacity: 0;
  pointer-events: none;
}

.add-email-turnstile {
  margin-top: 15px;
}

.turnstile-show {
  opacity: 1;
}

.turnstile-hide {
  opacity: 0;
  pointer-events: none;
  position: fixed;
}
</style>
