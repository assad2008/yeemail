<template>
  <div class="account-box">
    <div class="head-opt">
      <div class="head-title">
        <span>{{ $t('account') }}</span>
        <span class="count-pill" v-if="accounts.length">{{ accounts.length }}</span>
      </div>
      <div class="head-actions">
        <el-tooltip v-if="hasPerm('account:add')" :content="$t('addAccount')" placement="bottom" :show-after="400">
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
        <div
          class="item"
          :class="itemBg(item.accountId)"
          v-for="(item, index) in accounts"
          :key="item.accountId"
          @click="changeAccount(item)"
        >
          <div class="account" :title="item.email">
            <span class="account-local">{{ splitEmail(item.email).local }}</span>
            <span class="account-domain" v-if="splitEmail(item.email).domain">@{{ splitEmail(item.email).domain }}</span>
            <span class="account-unread" v-if="unreadOf(item)">{{ unreadOf(item) > 99 ? '99+' : unreadOf(item) }}</span>
          </div>
          <div class="opt">
            <div class="send-email" @click.stop>
              <el-tooltip
                :content="item.allReceive ? $t('allReceiveOn') : $t('allReceiveOff')"
                placement="top"
                :show-after="400"
              >
                <button
                  type="button"
                  class="receive-pill"
                  :class="{ 'is-all': item.allReceive }"
                  @click="setAllReceive(item)"
                >
                  <svg v-if="item.allReceive" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" width="14" height="14">
                    <path d="M22 12h-6l-2 3h-4l-2-3H2" />
                    <path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" />
                  </svg>
                  <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="14" height="14">
                    <rect x="2" y="4" width="20" height="16" rx="2.5" />
                    <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
                  </svg>
                  <span v-if="item.allReceive">{{ $t('allReceive') }}</span>
                </button>
              </el-tooltip>
            </div>
            <div class="settings" @click.stop>
              <el-tooltip :content="$t('copyAddress')" placement="top" :show-after="400">
                <button type="button" class="mini-btn" @click.stop="copyAccount(item.email)" :aria-label="$t('copy')">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="14" height="14">
                    <rect x="9" y="9" width="12" height="12" rx="2.5" />
                    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                  </svg>
                </button>
              </el-tooltip>

              <span class="mini-btn is-disabled" v-if="showNullSetting(item)">
                <svg viewBox="0 0 24 24" fill="currentColor" width="15" height="15">
                  <circle cx="5" cy="12" r="1.6" />
                  <circle cx="12" cy="12" r="1.6" />
                  <circle cx="19" cy="12" r="1.6" />
                </svg>
              </span>

              <el-dropdown v-else trigger="click">
                <button type="button" class="mini-btn" :aria-label="$t('moreActions')">
                  <svg viewBox="0 0 24 24" fill="currentColor" width="15" height="15">
                    <circle cx="5" cy="12" r="1.6" />
                    <circle cx="12" cy="12" r="1.6" />
                    <circle cx="19" cy="12" r="1.6" />
                  </svg>
                </button>
                <template #dropdown>
                  <el-dropdown-menu>
                    <el-dropdown-item v-if="hasPerm('email:send')" @click="openSetName(item)">{{ $t('rename') }}</el-dropdown-item>
                    <el-dropdown-item @click="openSignature(item)">{{ $t('setSignature') }}</el-dropdown-item>
                    <el-dropdown-item v-if="item.accountId !== userStore.user.account.accountId" @click="setAsTop(item, index)">{{ $t('pin') }}</el-dropdown-item>
                    <el-dropdown-item v-if="item.accountId !== userStore.user.account.accountId && hasPerm('account:delete')"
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
                <el-skeleton-item variant="p" style="width: 78%; height: 16px; margin-bottom: 12px; border-radius: 4px" />
                <div style="display: flex; justify-content: space-between">
                  <el-skeleton-item variant="text" style="width: 36px; height: 14px" />
                  <el-skeleton-item variant="text" style="width: 44px; height: 14px" />
                </div>
              </div>
            </template>
          </el-skeleton>
        </template>

        <!-- Follow Loading Skeleton -->
        <template v-if="accounts.length > 0 && !noLoading">
          <el-skeleton animated>
            <template #template>
              <div class="item skeleton-item">
                <el-skeleton-item variant="p" style="width: 75%; height: 16px; margin-bottom: 12px; border-radius: 4px" />
                <div style="display: flex; justify-content: space-between">
                  <el-skeleton-item variant="text" style="width: 36px; height: 14px" />
                  <el-skeleton-item variant="text" style="width: 44px; height: 14px" />
                </div>
              </div>
            </template>
          </el-skeleton>
        </template>

        <div class="noLoading" v-if="noLoading && accounts.length > 0">
          <div>{{ $t('noMoreData') }}</div>
        </div>
        <div class="empty" v-if="noLoading && accounts.length === 0">
          <el-empty :image-size="72" :description="$t('noMessagesFound')"/>
        </div>
      </div>
    </el-scrollbar>

    <el-dialog v-model="showAdd" :title="$t('addAccount')">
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

    <el-dialog v-model="setNameShow" :title="$t('changeUserName')">
      <div class="container">
        <el-input v-model="accountName" type="text" :placeholder="$t('username')" autocomplete="off" @keyup.enter="setName">
        </el-input>
        <el-button class="btn" type="primary" @click="setName" :loading="setNameLoading">
          {{ $t('save') }}
        </el-button>
      </div>
    </el-dialog>

    <el-dialog v-model="signatureShow" :title="$t('signatureAccount')" width="520">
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
import { hasPerm } from "@/perm/perm.js"
import { useI18n } from "vue-i18n";
import { AccountAllReceiveEnum } from "@/enums/account-enum.js";
import { reloadTurnstileScript } from "@/utils/turnstile-script.js";

const { t } = useI18n();
const userStore = useUserStore();
const accountStore = useAccountStore();
const settingStore = useSettingStore();
const emailStore = useEmailStore();
const showAdd = ref(false)
const addLoading = ref(false);
const domainList = computed(() => settingStore.domainList)
const accounts = reactive([])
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

function splitEmail(email = '') {
  const idx = email.indexOf('@')
  if (idx === -1) return { local: email, domain: '' }
  return { local: email.slice(0, idx), domain: email.slice(idx + 1) }
}

watch(() => accountStore.changeUserAccountName, () => {
  if (accounts[0]) {
    accounts[0].name = accountStore.changeUserAccountName
  }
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

function showNullSetting(item) {
  return !hasPerm('email:send') && !(item.accountId !== userStore.user.account.accountId && hasPerm('account:delete'))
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
  getAccountList()
}

function changeAccount(account) {
  accountStore.currentAccountId = account.accountId
  accountStore.currentAccount = account
}

function add() {
  addForm.suffix = addForm.suffix || settingStore.domainList[0]
  showAdd.value = true
  setTimeout(() => {
    addRef.value.focus()
  }, 100)
}

function setAsTop(account, index) {
  accountSetAsTop(account.accountId).then(() => {
    ElMessage({
      message: t('setSuccess'),
      type: 'success',
      plain: true,
    })

    const [item] = accounts.splice(index, 1);
    accounts.splice(1, 0, item);
  });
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
    if (accounts.length === 0) {
      accountStore.currentAccount = list[0]
    }

    accounts.push(...list)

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

    .count-pill {
      font-size: 11px;
      font-weight: 600;
      line-height: 1;
      padding: 3px 7px;
      border-radius: 999px;
      background: var(--base-fill);
      color: var(--secondary-text-color);
      font-variant-numeric: tabular-nums;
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

    .noLoading {
      display: flex;
      justify-content: center;
      align-items: center;
      padding: 12px 0 18px;
      font-size: 12px;
      color: var(--secondary-text-color);
    }
  }

  .account-list {
    padding: 8px;
    display: flex;
    flex-direction: column;
    gap: 6px;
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

  .item {
    position: relative;
    background-color: var(--surface-card);
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 10px;
    padding: 10px 11px;
    cursor: pointer;
    transition: background-color 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease;

    &:hover {
      border-color: var(--light-border);
      background-color: var(--el-bg-color);
    }

    .account {
      font-size: 13.5px;
      line-height: 1.35;
      margin-bottom: 10px;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;

      .account-local {
        font-weight: 500;
        color: var(--el-text-color-primary);
      }

      .account-domain {
        font-weight: 400;
        color: var(--secondary-text-color);
      }

      .account-unread {
        margin-left: 6px;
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
        vertical-align: 1px;
        font-variant-numeric: tabular-nums;
      }
    }

    .opt {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 6px;

      .settings {
        display: inline-flex;
        align-items: center;
        gap: 2px;
      }

      .send-email {
        display: inline-flex;
        align-items: center;
      }
    }
  }

  .skeleton-item {
    cursor: default;
  }

  .item-choose {
    background: var(--choose-account-background);
    border-color: var(--choose-account-border);

    &:hover {
      background: var(--choose-account-background);
      border-color: var(--choose-account-border);
    }

    .account .account-local {
      font-weight: 600;
      color: var(--el-color-primary);
    }
  }

  .receive-pill {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    height: 24px;
    padding: 0 7px;
    border-radius: 6px;
    font-size: 11.5px;
    font-weight: 500;
    color: var(--secondary-text-color);
    cursor: pointer;
    transition: background-color 0.15s ease, color 0.15s ease;

    &:hover {
      background: var(--base-fill);
      color: var(--el-text-color-primary);
    }

    &.is-all {
      background: var(--el-color-primary-light-9);
      color: var(--el-color-primary);
      padding: 0 8px;

      &:hover {
        background: var(--el-color-primary-light-8);
      }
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
    transition: background-color 0.15s ease, color 0.15s ease;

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

:deep(.el-dialog) {
  width: 400px !important;
  @media (max-width: 440px) {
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
