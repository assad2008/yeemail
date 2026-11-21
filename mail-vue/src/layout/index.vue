<template>
  <el-container class="layout">
    <el-aside
        class="aside"
        :class="uiStore.asideShow ? 'aside-show' : 'el-aside-hide'">
      <Aside />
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
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { useUiStore } from "@/store/ui.js";
import { hasPerm } from "@/perm/perm.js";
import writer from '@/layout/write/index.vue'

const uiStore = useUiStore();
const writerRef = ref({})
const isMobile = ref(window.innerWidth < 1025)
const handleResize = () => {
  isMobile.value = window.innerWidth < 1025
  uiStore.asideShow = window.innerWidth > 1024;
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
  window.addEventListener('resize', handleResize)
  window.addEventListener('keydown', handleGlobalKeydown)
  handleResize()
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', handleResize)
  window.removeEventListener('keydown', handleGlobalKeydown)
})
</script>

<style lang="scss" scoped>
.el-aside-hide {
  position: fixed;
  left: 0;
  height: 100%;
  z-index: 100;
  transform: translateX(-100%);
  transition: transform 200ms cubic-bezier(0.4, 0, 0.2, 1);
}

.aside-show {
  transform: translateX(0);
  transition: transform 200ms cubic-bezier(0.4, 0, 0.2, 1);
  z-index: 101;
  @media (max-width: 1024px) {
    position: fixed;
    top: 0;
    left: 0;
    z-index: 101;
    height: 100%;
    background: var(--aside-backgound);
    box-shadow: var(--shadow-elevated);
  }
}

.el-aside {
  width: auto;
  overflow: visible;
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
