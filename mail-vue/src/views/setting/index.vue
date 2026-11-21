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

        <section class="setting-card danger-card" v-perm="'my:delete'">
          <div class="card-title danger-title">{{ $t('deleteUser') }}</div>
          <div class="danger-body">
            <p class="danger-desc">{{ $t('delAccountMsg') }}</p>
            <el-button type="danger" plain @click="deleteConfirm">{{ $t('deleteUserBtn') }}</el-button>
          </div>
        </section>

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
import { reactive, ref, defineOptions } from 'vue'
import { resetPassword, userDelete } from "@/request/my.js";
import { useUserStore } from "@/store/user.js";
import router from "@/router/index.js";
import { accountSetName } from "@/request/account.js";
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

.update-pwd {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
</style>
