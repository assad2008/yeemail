<template>
  <div :class="accountShow ? 'main-box-show' : 'main-box-hide'">
    <div :class="accountShow ? 'block-show' : 'block-hide'" @click="uiStore.accountShow = false"></div>
    <account id="mailbox-panel" :class="accountShow ? 'show' : 'hide'" :inert="!accountShow" @select-mailbox="closeMobileAccountPanel" />
    <router-view class="main-view" v-slot="{ Component,route }">
      <keep-alive :include="['email','all-email','send','sys-setting','star','user','role','analysis','reg-key','draft','trash','contact','mailbox']">
        <component :is="Component" :key="route.name"/>
      </keep-alive>
    </router-view>
  </div>
</template>
<script setup>
import account from '@/layout/account/index.vue'
import {useUiStore} from "@/store/ui.js";
import {computed, onBeforeUnmount, onMounted, watch} from "vue";
import { useRoute } from 'vue-router'
import { hasPerm } from "@/perm/perm.js"
import { sanitizeRichText } from "@/utils/email-html.js"

const uiStore = useUiStore();
const route = useRoute()
let  innerWidth =  window.innerWidth

let elNotification = null

const accountShow = computed(() => {
  return uiStore.accountShow && hasPerm('account:query')
})

function closeMobileAccountPanel() {
  if (window.innerWidth <= 767) uiStore.accountShow = false
}

watch(() => uiStore.changeNotice, () => {

  const settings = settingStore.settings

  let data = {
    notice: settings.notice,
    noticeWidth: settings.noticeWidth,
    noticeTitle: settings.noticeTitle,
    noticeContent: settings.noticeContent,
    noticeType: settings.noticeType,
    noticeDuration: settings.noticeDuration,
    noticePosition: settings.noticePosition,
    noticeOffset: settings.noticeOffset
  }

  showNotice(data)
})

watch(() => uiStore.changePreview, () => {
  showNotice(uiStore.previewData)
})

function showNotice(data) {

  if (data.notice === 1) {
    return;
  }

  if (elNotification) {
    elNotification.close()
  }

  const style = document.createElement('style');
  // noticeWidth 来自后台设置，做数字兜底，避免把任意字符串拼进 CSS。
  const noticeWidth = Number(data.noticeWidth) || 400;
  style.innerHTML = `
  .custom-notice.el-notification {
    --el-notification-width: min(${noticeWidth}px,calc(100% - 30px)) !important;
  }
  `;

  document.head.appendChild(style);

  elNotification = ElNotification({
    title: data.noticeTitle,
    message: `<div style="width: 100%;height: 100%;">${sanitizeRichText(data.noticeContent)}</div>`,
    type: data.noticeType === 'none' ? '' : data.noticeType,
    duration: data.noticeDuration,
    position: data.noticePosition,
    offset: data.noticeOffset,
    dangerouslyUseHTMLString: true,
    customClass: 'custom-notice'
  })
}

onMounted(() => {
  window.addEventListener('resize', handleResize)
  handleResize()
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', handleResize)
})

const handleResize = () => {
  if (['content','email','send'].includes(route.meta.name)) {
    if (innerWidth !==  window.innerWidth) {
      innerWidth = window.innerWidth;
      uiStore.accountShow = window.innerWidth > 767;
    }
  }
}

</script>
<style lang="scss" scoped>

.block-show {
  position: fixed;
  @media (max-width: 767px) {
    position: absolute;
    inset: 0;
    background: rgba(15, 23, 42, 0.45);
    backdrop-filter: blur(2px);
    -webkit-backdrop-filter: blur(2px);
    z-index: 10;
    transition: opacity 220ms ease;
  }
}

.block-hide {
  position: fixed;
  pointer-events: none;
  opacity: 0;
  transition: opacity 220ms ease;
}

.show {
  transition: transform 200ms cubic-bezier(0.4, 0, 0.2, 1), opacity 200ms ease;
  @media (max-width: 767px) {
    position: absolute;
    inset: 0 auto 0 0;
    z-index: 100;
    width: min(260px, 100%);
    box-shadow: var(--shadow-elevated);
  }
}

.hide {
  transition: transform 200ms cubic-bezier(0.4, 0, 0.2, 1), opacity 200ms ease;
  position: fixed;
  transform: translateX(-100%);
  opacity: 0;
  pointer-events: none;
  @media (max-width: 1024px) {
    width: 260px;
    z-index: 100;
  }
  @media (max-width: 767px) {
    position: absolute;
    inset: 0 auto 0 0;
    width: min(260px, 100%);
  }
}


.main-box-show {
  display: grid;
  grid-template-columns: 248px minmax(0, 1fr);
  height: calc(100% - 56px);
  position: relative;
  @media (max-width: 767px) {
    grid-template-columns: minmax(0, 1fr);
    height: calc(100% - 52px);
  }
}

.main-box-hide {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  height: calc(100% - 56px);
  position: relative;
  @media (max-width: 767px) {
    height: calc(100% - 52px);
  }
}


.main-view {
  background: var(--el-bg-color);
  min-width: 0;
  min-height: 0;
}


.navigation {
  height: 30px;
  border-bottom: solid 1px var(--el-menu-border-color);
  display: inline-flex;
  justify-items: center;
  align-items: center;
  width: 100%;
  .tag {
    background: var(--el-bg-color);
    margin-left: 5px;
  }
}
</style>
