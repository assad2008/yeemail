<template>
  <aside class="aside-shell" :class="{ 'is-collapsed': collapsed }">
    <el-tooltip :disabled="!collapsed" :content="settingStore.settings.title" placement="right" :show-after="200">
      <div class="brand-header">
        <img class="logo" :src="logoSrc" alt="" @error="onLogoError" />
        <div v-if="!collapsed" class="brand-title" :title="settingStore.settings.title">{{ settingStore.settings.title }}</div>
      </div>
    </el-tooltip>

    <div class="compose-wrap" v-perm="'email:send'">
      <el-tooltip :content="$t('composeShortcut')" placement="right" :show-after="collapsed ? 150 : 500">
        <button class="compose-bar" type="button" @click="openCompose" :aria-label="$t('compose')">
          <Icon icon="hugeicons:quill-write-01" width="18" height="18" />
          <span v-if="!collapsed" class="compose-label">{{ $t('compose') }}</span>
          <kbd v-if="!collapsed" class="shortcut-kbd">C</kbd>
        </button>
      </el-tooltip>
    </div>

    <el-scrollbar class="nav-scroll">
      <nav class="nav-list">
        <el-tooltip :disabled="!collapsed" :content="$t('inbox')" placement="right" :show-after="150">
          <button
            type="button"
            class="nav-item"
            :class="{ 'is-active': isNavActive('email', 'inbox') }"
            @click="router.push({ name: 'email' })"
            :aria-label="$t('inbox')"
          >
            <span class="nav-icon"><Icon icon="hugeicons:mailbox-01" width="18" height="18" /></span>
            <span v-if="!collapsed" class="menu-name">{{ $t('inbox') }}</span>
            <span v-if="unreadTotal > 0" class="nav-count">{{ unreadTotal > 99 ? '99+' : unreadTotal }}</span>
          </button>
        </el-tooltip>

        <el-tooltip v-if="hasPerm('email:send')" :disabled="!collapsed" :content="$t('sent')" placement="right" :show-after="150">
          <button
            type="button"
            class="nav-item"
            :class="{ 'is-active': isNavActive('send', 'sent') }"
            @click="router.push({ name: 'send' })"
            :aria-label="$t('sent')"
          >
            <span class="nav-icon"><Icon icon="cil:send" width="17" height="17" /></span>
            <span v-if="!collapsed" class="menu-name">{{ $t('sent') }}</span>
          </button>
        </el-tooltip>

        <el-tooltip v-if="hasPerm('email:send')" :disabled="!collapsed" :content="$t('drafts')" placement="right" :show-after="150">
          <button
            type="button"
            class="nav-item"
            :class="{ 'is-active': route.meta.name === 'draft' }"
            @click="router.push({ name: 'draft' })"
            :aria-label="$t('drafts')"
          >
            <span class="nav-icon"><Icon icon="ep:document" width="17" height="17" /></span>
            <span v-if="!collapsed" class="menu-name">{{ $t('drafts') }}</span>
          </button>
        </el-tooltip>

        <el-tooltip :disabled="!collapsed" :content="$t('starred')" placement="right" :show-after="150">
          <button
            type="button"
            class="nav-item"
            :class="{ 'is-active': isNavActive('star', 'starred') }"
            @click="router.push({ name: 'star' })"
            :aria-label="$t('starred')"
          >
            <span class="nav-icon"><Icon icon="solar:star-line-duotone" width="18" height="18" /></span>
            <span v-if="!collapsed" class="menu-name">{{ $t('starred') }}</span>
          </button>
        </el-tooltip>

        <el-tooltip v-if="hasPerm('all-email:query')" :disabled="!collapsed" :content="$t('allMail')" placement="right" :show-after="150">
          <button
            type="button"
            class="nav-item"
            :class="{ 'is-active': isNavActive('all-email', 'all-mail') }"
            @click="router.push({ name: 'all-email' })"
            :aria-label="$t('allMail')"
          >
            <span class="nav-icon"><Icon icon="fluent:mail-list-28-regular" width="19" height="19" /></span>
            <span v-if="!collapsed" class="menu-name">{{ $t('allMail') }}</span>
          </button>
        </el-tooltip>

        <el-tooltip v-if="hasPerm('email:delete')" :disabled="!collapsed" :content="$t('trash')" placement="right" :show-after="150">
          <button
            type="button"
            class="nav-item"
            :class="{ 'is-active': isNavActive('trash', 'deleted') }"
            @click="router.push({ name: 'trash' })"
            :aria-label="$t('trash')"
          >
            <span class="nav-icon"><Icon icon="mdi:email-remove" width="18" height="18" /></span>
            <span v-if="!collapsed" class="menu-name">{{ $t('trash') }}</span>
          </button>
        </el-tooltip>

        <el-tooltip :disabled="!collapsed" :content="$t('archive')" placement="right" :show-after="150">
          <button
            type="button"
            class="nav-item"
            :class="{ 'is-active': isNavActive('archive', 'archive') }"
            @click="router.push({ name: 'archive' })"
            :aria-label="$t('archive')"
          >
            <span class="nav-icon"><Icon icon="mdi:archive-outline" width="18" height="18" /></span>
            <span v-if="!collapsed" class="menu-name">{{ $t('archive') }}</span>
          </button>
        </el-tooltip>

        <el-tooltip :disabled="!collapsed" :content="$t('contacts')" placement="right" :show-after="150">
          <button
            type="button"
            class="nav-item"
            :class="{ 'is-active': route.meta.name === 'contact' }"
            @click="router.push({ name: 'contact' })"
            :aria-label="$t('contacts')"
          >
            <span class="nav-icon"><Icon icon="mdi:account-multiple-outline" width="18" height="18" /></span>
            <span v-if="!collapsed" class="menu-name">{{ $t('contacts') }}</span>
          </button>
        </el-tooltip>

        <div class="label-section">
          <div class="label-head" v-if="!collapsed">
            <span class="label-title">{{ $t('labels') }}</span>
            <el-tooltip :content="$t('labelManage')" placement="right" :show-after="200">
              <button type="button" class="label-manage-btn" :aria-label="$t('labelManage')" @click="labelManageShow = true">
                <Icon icon="mdi:cog-outline" width="14" height="14" />
              </button>
            </el-tooltip>
          </div>

          <el-tooltip
            v-for="item in labelStore.folders"
            :key="'folder-' + item.labelId"
            :disabled="!collapsed"
            :content="item.name"
            placement="right"
            :show-after="150"
          >
            <button
              type="button"
              class="nav-item label-item"
              :class="{ 'is-active': isLabelActive(item.labelId) }"
              @click="openLabel(item)"
              :aria-label="item.name"
            >
              <span class="nav-icon"><Icon icon="mdi:folder-outline" width="17" height="17" :color="item.color || undefined" /></span>
              <span v-if="!collapsed" class="menu-name">{{ item.name }}</span>
              <span v-if="!collapsed && item.unread" class="nav-count">{{ item.unread > 99 ? '99+' : item.unread }}</span>
            </button>
          </el-tooltip>

          <el-tooltip
            v-for="item in labelStore.tags"
            :key="'tag-' + item.labelId"
            :disabled="!collapsed"
            :content="item.name"
            placement="right"
            :show-after="150"
          >
            <button
              type="button"
              class="nav-item label-item"
              :class="{ 'is-active': isLabelActive(item.labelId) }"
              @click="openLabel(item)"
              :aria-label="item.name"
            >
              <span class="nav-icon"><Icon icon="mdi:label-outline" width="16" height="16" :color="item.color || undefined" /></span>
              <span v-if="!collapsed" class="menu-name">{{ item.name }}</span>
              <span v-if="!collapsed && item.unread" class="nav-count">{{ item.unread > 99 ? '99+' : item.unread }}</span>
            </button>
          </el-tooltip>
        </div>

        <div
          class="manage-section"
          v-perm="['user:query','role:query','setting:query','analysis:query','reg-key:query']"
        >
          <div class="section-divider"></div>
          <div v-if="!collapsed" class="manage-title">{{ $t('manage') }}</div>
        </div>

        <el-tooltip v-if="hasPerm('analysis:query')" :disabled="!collapsed" :content="$t('analytics')" placement="right" :show-after="150">
          <button
            type="button"
            class="nav-item"
            :class="{ 'is-active': route.meta.name === 'analysis' }"
            @click="router.push({ name: 'analysis' })"
            :aria-label="$t('analytics')"
          >
            <span class="nav-icon"><Icon icon="fluent:data-pie-20-regular" width="19" height="19" /></span>
            <span v-if="!collapsed" class="menu-name">{{ $t('analytics') }}</span>
          </button>
        </el-tooltip>

        <el-tooltip v-if="hasPerm('user:query')" :disabled="!collapsed" :content="$t('allUsers')" placement="right" :show-after="150">
          <button
            type="button"
            class="nav-item"
            :class="{ 'is-active': route.meta.name === 'user' }"
            @click="router.push({ name: 'user' })"
            :aria-label="$t('allUsers')"
          >
            <span class="nav-icon"><Icon icon="si:user-alt-2-line" width="18" height="18" /></span>
            <span v-if="!collapsed" class="menu-name">{{ $t('allUsers') }}</span>
          </button>
        </el-tooltip>

        <el-tooltip v-if="hasPerm('role:query')" :disabled="!collapsed" :content="$t('permissions')" placement="right" :show-after="150">
          <button
            type="button"
            class="nav-item"
            :class="{ 'is-active': route.meta.name === 'role' }"
            @click="router.push({ name: 'role' })"
            :aria-label="$t('permissions')"
          >
            <span class="nav-icon"><Icon icon="fluent:lock-closed-16-regular" width="18" height="18" /></span>
            <span v-if="!collapsed" class="menu-name">{{ $t('permissions') }}</span>
          </button>
        </el-tooltip>

        <el-tooltip v-if="hasPerm('reg-key:query')" :disabled="!collapsed" :content="$t('inviteCode')" placement="right" :show-after="150">
          <button
            type="button"
            class="nav-item"
            :class="{ 'is-active': route.meta.name === 'reg-key' }"
            @click="router.push({ name: 'reg-key' })"
            :aria-label="$t('inviteCode')"
          >
            <span class="nav-icon"><Icon icon="fluent:fingerprint-20-filled" width="18" height="18" /></span>
            <span v-if="!collapsed" class="menu-name">{{ $t('inviteCode') }}</span>
          </button>
        </el-tooltip>

        <el-tooltip v-if="hasPerm('*')" :disabled="!collapsed" :content="$t('otpSmsTitle')" placement="right" :show-after="150">
          <button
            type="button"
            class="nav-item"
            :class="{ 'is-active': route.meta.name === 'otp-sms' }"
            @click="router.push({ name: 'otp-sms' })"
            :aria-label="$t('otpSmsTitle')"
          >
            <span class="nav-icon"><Icon icon="mdi:message-text-outline" width="18" height="18" /></span>
            <span v-if="!collapsed" class="menu-name">{{ $t('otpSmsTitle') }}</span>
          </button>
        </el-tooltip>

        <el-tooltip v-if="hasPerm('setting:query')" :disabled="!collapsed" :content="$t('SystemSettings')" placement="right" :show-after="150">
          <button
            type="button"
            class="nav-item"
            :class="{ 'is-active': route.meta.name === 'sys-setting' }"
            @click="router.push({ name: 'sys-setting' })"
            :aria-label="$t('SystemSettings')"
          >
            <span class="nav-icon"><Icon icon="eos-icons:system-ok-outlined" width="17" height="17" /></span>
            <span v-if="!collapsed" class="menu-name">{{ $t('SystemSettings') }}</span>
          </button>
        </el-tooltip>
      </nav>
    </el-scrollbar>

    <labelManage v-model="labelManageShow" @changed="onLabelsChanged" />
  </aside>
</template>

<script setup>
import router from "@/router/index.js";
import { computed, onMounted, ref, watch } from "vue";
import { useRoute } from "vue-router";
import { Icon } from "@iconify/vue";
import { useSettingStore } from "@/store/setting.js";
import { useUiStore } from "@/store/ui.js";
import { useEmailStore } from "@/store/email.js";
import { useLabelStore } from "@/store/label.js";
import labelManage from "@/components/label-manage/index.vue";
import { hasPerm } from "@/perm/perm.js";
import { cvtR2Url } from "@/utils/convert.js";

defineProps({
  collapsed: {
    type: Boolean,
    default: false
  }
})

const settingStore = useSettingStore();
const uiStore = useUiStore();
const emailStore = useEmailStore();
const labelStore = useLabelStore();
const route = useRoute();
const labelManageShow = ref(false);
const defaultLogo = `${import.meta.env.BASE_URL}mail.png`
const customLogoFailed = ref(false)
const logoSrc = computed(() => {
  const logo = settingStore.settings.logo
  if (!logo || customLogoFailed.value) {
    return defaultLogo
  }
  return cvtR2Url(logo)
})
const unreadTotal = computed(() => Number(emailStore.unreadTotal || 0))

watch(() => settingStore.settings.logo, () => {
  customLogoFailed.value = false
})

function onLogoError() {
  if (settingStore.settings.logo) {
    customLogoFailed.value = true
  }
}

onMounted(() => {
  labelStore.refresh()
})

function openCompose() {
  uiStore.writerRef.open()
}

function isNavActive(metaName, mailboxName) {
  return route.meta.name === metaName || (route.meta.name === 'content' && route.params.mailbox === mailboxName)
}

function isLabelActive(labelId) {
  return route.meta.name === 'label' && Number(route.params.labelId) === Number(labelId)
}

function openLabel(item) {
  router.push({ name: 'label', params: { labelId: item.labelId } })
}

function onLabelsChanged() {
  labelStore.refresh(true)
}
</script>

<style lang="scss" scoped>
.aside-shell {
  width: 232px;
  height: 100%;
  display: flex;
  flex-direction: column;
  background: var(--aside-backgound);
  border-right: 1px solid var(--light-border-color);
  user-select: none;
  overflow: hidden;
  transition: width 200ms cubic-bezier(0.4, 0, 0.2, 1);

  &.is-collapsed {
    width: 64px;

    .brand-header {
      justify-content: center;
      padding: 0;
    }

    .compose-wrap {
      padding: 6px 12px 12px;
    }

    .compose-bar {
      width: 40px;
      height: 40px;
      padding: 0;
      margin: 0 auto;
    }

    .nav-list {
      padding: 2px 10px 16px;
      align-items: center;
    }

    .nav-item {
      width: 44px;
      padding: 0;
      justify-content: center;
      gap: 0;
    }

    .manage-section {
      width: 100%;
      padding: 8px 6px;

      .section-divider {
        margin-bottom: 0;
      }
    }
  }
}

.brand-header {
  height: 56px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 0 16px;
  color: var(--el-text-color-primary);

  @media (max-width: 767px) {
    height: 52px;
  }

  .logo {
    width: 28px;
    height: 28px;
    flex-shrink: 0;
    object-fit: contain;
    border-radius: 7px;
  }

  .brand-title {
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, "Helvetica Neue", Helvetica, Arial, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "微软雅黑", sans-serif;
    font-size: 20px;
    font-weight: 800;
    line-height: 1.2;
    letter-spacing: 0.01em;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
}

.compose-wrap {
  padding: 6px 12px 12px;
  flex-shrink: 0;

  @media (max-width: 767px) {
    display: none;
  }
}

.compose-bar {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  width: 100%;
  height: 40px;
  padding: 0 14px;
  border: 0;
  border-radius: 10px;
  background: linear-gradient(135deg, #4f46e5 0%, #6366f1 100%);
  color: #ffffff;
  font-family: inherit;
  font-size: 14px;
  font-weight: 500;
  line-height: 1;
  cursor: pointer;
  box-shadow: 0 4px 12px -2px rgba(79, 70, 229, 0.35), inset 0 1px 0 rgba(255, 255, 255, 0.16);
  transition: transform 0.15s ease, box-shadow 0.15s ease, filter 0.15s ease, width 200ms ease;

  &:hover {
    filter: brightness(1.06);
    transform: translateY(-1px);
    box-shadow: 0 8px 18px -4px rgba(79, 70, 229, 0.42), inset 0 1px 0 rgba(255, 255, 255, 0.2);
  }

  &:active {
    transform: translateY(0);
    filter: brightness(0.98);
  }

  .shortcut-kbd {
    position: absolute;
    right: 10px;
    font-family: inherit;
    font-size: 11px;
    font-weight: 600;
    line-height: 1;
    padding: 3px 6px;
    border-radius: 5px;
    background: rgba(255, 255, 255, 0.18);
    color: rgba(255, 255, 255, 0.9);
    opacity: 0.75;
    transition: opacity 0.15s ease;
  }

  &:hover .shortcut-kbd {
    opacity: 1;
  }
}

.nav-scroll {
  flex: 1;
  min-height: 0;
}

.nav-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 2px 10px 16px;
}

.nav-item {
  position: relative;
  display: flex;
  align-items: center;
  gap: 11px;
  width: 100%;
  height: 38px;
  padding: 0 12px;
  border-radius: 9px;
  color: var(--aside-text-color);
  font-size: 14px;
  font-weight: 450;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease;

  .nav-icon {
    width: 20px;
    height: 20px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    color: var(--aside-muted-color);
    transition: color 0.15s ease;
  }

  .menu-name {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  @media (hover: hover) {
    &:hover {
      background: var(--aside-menu-hover-background);
      color: var(--el-text-color-primary);

      .nav-icon {
        color: var(--el-text-color-primary);
      }
    }
  }

  &.is-active {
    background: var(--aside-menu-active-background);
    color: var(--aside-menu-active-color);
    font-weight: 600;

    &::before {
      content: "";
      position: absolute;
      left: 0;
      top: 9px;
      bottom: 9px;
      width: 3px;
      border-radius: 0 3px 3px 0;
      background: var(--el-color-primary);
    }

    .nav-icon {
      color: var(--aside-menu-active-color);
    }
  }
}

.nav-count {
  margin-left: auto;
  min-width: 18px;
  height: 17px;
  padding: 0 5px;
  border-radius: 9px;
  background: var(--el-color-primary);
  color: #fff;
  font-size: 10.5px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-variant-numeric: tabular-nums;
}

.label-section {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding-top: 4px;
}

.label-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 12px 4px;

  .label-title {
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--aside-muted-color);
  }

  .label-manage-btn {
    width: 22px;
    height: 22px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--aside-muted-color);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;

    &:hover {
      background: var(--aside-menu-hover-background);
      color: var(--el-text-color-primary);
    }
  }
}

.label-item {
  height: 34px;
  font-size: 13.5px;

  .nav-icon {
    width: 18px;
    height: 18px;
  }

  .menu-name {
    flex: 1;
    min-width: 0;
  }
}

.manage-section {
  padding: 10px 10px 4px;

  .section-divider {
    height: 1px;
    background: var(--light-border-color);
    margin-bottom: 12px;
  }

  .manage-title {
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--aside-muted-color);
    padding-left: 2px;
  }
}
</style>
