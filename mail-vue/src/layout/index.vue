<template>
  <el-container class="layout">
    <el-aside
        class="aside"
        :class="asideClasses">
      <Aside :collapsed="isDesktopCollapsed" />
    </el-aside>
    <div
        :class="(uiStore.asideShow && isMobile) ? 'overlay-show' : 'overlay-hide'"
        @click="uiStore.asideShow = false"
    ></div>
    <el-container class="main-container">
      <el-main>
        <el-header>
          <Header />
        </el-header>
        <Main />
      </el-main>
    </el-container>
  </el-container>
  <writer ref="writerRef" />
</template>

<script setup>
import Aside from '@/layout/aside/index.vue'
import Header from '@/layout/header/index.vue'
import Main from '@/layout/main/index.vue'
import { computed, ref, onMounted, onBeforeUnmount } from 'vue'
import { useUiStore } from "@/store/ui.js";
import { hasPerm } from "@/perm/perm.js";
import writer from '@/layout/write/index.vue'

const uiStore = useUiStore();
const writerRef = ref({})
const isMobile = ref(window.innerWidth < 1025)
const isDesktopCollapsed = computed(() => !isMobile.value && !uiStore.asideShow)
const asideClasses = computed(() => {
  if (isMobile.value) {
    return uiStore.asideShow ? 'aside-mobile-show' : 'aside-mobile-hide'
  }
  return uiStore.asideShow ? 'aside-desktop-expanded' : 'aside-desktop-collapsed'
})

const handleResize = () => {
  const nextMobile = window.innerWidth < 1025
  if (nextMobile !== isMobile.value) {
    isMobile.value = nextMobile
    uiStore.asideShow = !nextMobile
  }
}

const handleGlobalKeydown = (event) => {
  if (event.metaKey || event.ctrlKey || event.altKey) return
  if (event.key.toLowerCase() !== 'c') return
  const target = event.target
  if (
    target instanceof HTMLElement &&
    (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
  ) {
    return
  }
  if (document.querySelector('.el-overlay, .search-panel-shell')) return
  const writeBox = document.querySelector('.write-box')
  if (writeBox && writeBox.offsetParent !== null) return
  if (!hasPerm('email:send')) return
  event.preventDefault()
  uiStore.writerRef?.open?.()
}

onMounted(() => {
  uiStore.writerRef = writerRef
  uiStore.asideShow = window.innerWidth > 1024
  window.addEventListener('resize', handleResize)
  window.addEventListener('keydown', handleGlobalKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', handleResize)
  window.removeEventListener('keydown', handleGlobalKeydown)
})
</script>

<style lang="scss" scoped>
.el-aside {
  width: auto;
  flex-shrink: 0;
  overflow: visible;
  transition: width 200ms cubic-bezier(0.4, 0, 0.2, 1), transform 200ms cubic-bezier(0.4, 0, 0.2, 1);
}

.aside-desktop-expanded {
  width: 232px;
  z-index: 101;
}

.aside-desktop-collapsed {
  width: 64px;
  z-index: 101;
}

.aside-mobile-hide {
  position: fixed;
  top: 0;
  left: 0;
  height: 100%;
  width: 232px;
  z-index: 100;
  transform: translateX(-100%);
  pointer-events: none;
}

.aside-mobile-show {
  position: fixed;
  top: 0;
  left: 0;
  height: 100%;
  width: 232px;
  z-index: 101;
  transform: translateX(0);
  background: var(--aside-backgound);
  box-shadow: var(--shadow-elevated);
}

.layout {
  height: 100%;
  position: fixed;
  width: 100%;
  top: 0;
  left: 0;
  overflow: hidden;
  background: var(--el-bg-color);
}

.main-container {
  flex: 1;
  min-height: 100%;
  min-width: 0;
  background: var(--el-bg-color);
  overflow: hidden;
}

.el-main {
  padding: 0;
  height: 100%;
  overflow: hidden;
}

.el-header {
  height: 56px;
  background: var(--el-bg-color);
  border-bottom: 1px solid var(--light-border-color);
  padding: 0;
  @media (max-width: 767px) {
    height: 52px;
  }
}

.overlay-show {
  position: fixed;
  top: 0;
  left: 0;
  width: 100vw;
  height: 100vh;
  background: rgba(15, 23, 42, 0.4);
  backdrop-filter: blur(2px);
  -webkit-backdrop-filter: blur(2px);
  z-index: 99;
  transition: opacity 220ms ease;
}

.overlay-hide {
  position: fixed;
  pointer-events: none;
  opacity: 0;
  transition: opacity 220ms ease;
}
</style>
