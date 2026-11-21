<template>
  <aside class="aside-shell">
    <div class="brand-header" :class="{ 'title-display': titleUsesDisplayFont }">
      <img class="logo" :src="logoUrl" alt="" />
      <div class="brand-title" :title="settingStore.settings.title">{{ settingStore.settings.title }}</div>
    </div>

    <div class="compose-wrap" v-perm="'email:send'">
      <el-tooltip :content="$t('composeShortcut')" placement="right" :show-after="500">
        <button class="compose-bar" type="button" @click="openCompose">
          <Icon icon="hugeicons:quill-write-01" width="18" height="18" />
          <span class="compose-label">{{ $t('compose') }}</span>
          <kbd class="shortcut-kbd">C</kbd>
        </button>
      </el-tooltip>
    </div>

    <el-scrollbar class="nav-scroll">
      <nav class="nav-list">
        <button
          type="button"
          class="nav-item"
          :class="{ 'is-active': isNavActive('email', 'inbox') }"
          @click="router.push({ name: 'email' })"
        >
          <span class="nav-icon"><Icon icon="hugeicons:mailbox-01" width="18" height="18" /></span>
          <span class="menu-name">{{ $t('inbox') }}</span>
        </button>

        <button
          type="button"
          v-perm="'email:send'"
          class="nav-item"
          :class="{ 'is-active': isNavActive('send', 'sent') }"
          @click="router.push({ name: 'send' })"
        >
          <span class="nav-icon"><Icon icon="cil:send" width="17" height="17" /></span>
          <span class="menu-name">{{ $t('sent') }}</span>
        </button>

        <button
          type="button"
          v-perm="'email:send'"
          class="nav-item"
          :class="{ 'is-active': route.meta.name === 'draft' }"
          @click="router.push({ name: 'draft' })"
        >
          <span class="nav-icon"><Icon icon="ep:document" width="17" height="17" /></span>
          <span class="menu-name">{{ $t('drafts') }}</span>
        </button>

        <button
          type="button"
          class="nav-item"
          :class="{ 'is-active': isNavActive('star', 'starred') }"
          @click="router.push({ name: 'star' })"
        >
          <span class="nav-icon"><Icon icon="solar:star-line-duotone" width="18" height="18" /></span>
          <span class="menu-name">{{ $t('starred') }}</span>
        </button>

        <button
          type="button"
          class="nav-item"
          :class="{ 'is-active': route.meta.name === 'setting' }"
          @click="router.push({ name: 'setting' })"
        >
          <span class="nav-icon"><Icon icon="fluent:settings-48-regular" width="18" height="18" /></span>
          <span class="menu-name">{{ $t('settings') }}</span>
        </button>

        <div
          class="manage-section"
          v-perm="['all-email:query','user:query','role:query','setting:query','analysis:query','reg-key:query']"
        >
          <div class="section-divider"></div>
          <div class="manage-title">{{ $t('manage') }}</div>
        </div>

        <button
          type="button"
          v-perm="'analysis:query'"
          class="nav-item"
          :class="{ 'is-active': route.meta.name === 'analysis' }"
          @click="router.push({ name: 'analysis' })"
        >
          <span class="nav-icon"><Icon icon="fluent:data-pie-20-regular" width="19" height="19" /></span>
          <span class="menu-name">{{ $t('analytics') }}</span>
        </button>

        <button
          type="button"
          v-perm="'user:query'"
          class="nav-item"
          :class="{ 'is-active': route.meta.name === 'user' }"
          @click="router.push({ name: 'user' })"
        >
          <span class="nav-icon"><Icon icon="si:user-alt-2-line" width="18" height="18" /></span>
          <span class="menu-name">{{ $t('allUsers') }}</span>
        </button>

        <button
          type="button"
          v-perm="'all-email:query'"
          class="nav-item"
          :class="{ 'is-active': isNavActive('all-email', 'all-mail') }"
          @click="router.push({ name: 'all-email' })"
        >
          <span class="nav-icon"><Icon icon="fluent:mail-list-28-regular" width="19" height="19" /></span>
          <span class="menu-name">{{ $t('allMail') }}</span>
        </button>

        <button
          type="button"
          v-perm="'role:query'"
          class="nav-item"
          :class="{ 'is-active': route.meta.name === 'role' }"
          @click="router.push({ name: 'role' })"
        >
          <span class="nav-icon"><Icon icon="fluent:lock-closed-16-regular" width="18" height="18" /></span>
          <span class="menu-name">{{ $t('permissions') }}</span>
        </button>

        <button
          type="button"
          v-perm="'reg-key:query'"
          class="nav-item"
          :class="{ 'is-active': route.meta.name === 'reg-key' }"
          @click="router.push({ name: 'reg-key' })"
        >
          <span class="nav-icon"><Icon icon="fluent:fingerprint-20-filled" width="18" height="18" /></span>
          <span class="menu-name">{{ $t('inviteCode') }}</span>
        </button>

        <button
          type="button"
          v-perm="'setting:query'"
          class="nav-item"
          :class="{ 'is-active': route.meta.name === 'sys-setting' }"
          @click="router.push({ name: 'sys-setting' })"
        >
          <span class="nav-icon"><Icon icon="eos-icons:system-ok-outlined" width="17" height="17" /></span>
          <span class="menu-name">{{ $t('SystemSettings') }}</span>
        </button>
      </nav>
    </el-scrollbar>
  </aside>
</template>

<script setup>
import router from "@/router/index.js";
import { computed } from "vue";
import { useRoute } from "vue-router";
import { Icon } from "@iconify/vue";
import { useSettingStore } from "@/store/setting.js";
import { useUiStore } from "@/store/ui.js";

const settingStore = useSettingStore();
const uiStore = useUiStore();
const route = useRoute();
const logoUrl = `${import.meta.env.BASE_URL}mail.png`
const titleUsesDisplayFont = computed(() => !/\p{Script=Han}/u.test(settingStore.settings.title || ''))

function openCompose() {
  uiStore.writerRef.open()
}

function isNavActive(metaName, mailboxName) {
  return route.meta.name === metaName || (route.meta.name === 'content' && route.params.mailbox === mailboxName)
}
</script>

<style lang="scss" scoped>
@font-face {
  font-family: "BAHAMASB";
  src: url("/fonts/BAHAMASB.woff") format("woff");
  font-weight: normal;
  font-style: normal;
  font-display: swap;
}

.aside-shell {
  width: 232px;
  height: 100%;
  display: flex;
  flex-direction: column;
  background: var(--aside-backgound);
  border-right: 1px solid var(--light-border-color);
  user-select: none;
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
    font-size: 16px;
    font-weight: 700;
    letter-spacing: -0.01em;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  &.title-display .brand-title {
    font-family: "BAHAMASB", Inter, "Helvetica Neue", Helvetica, sans-serif;
    font-size: 20px;
    font-weight: normal;
    letter-spacing: 0.01em;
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
  transition: transform 0.15s ease, box-shadow 0.15s ease, filter 0.15s ease;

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
