<template>
  <button
    type="button"
    class="hamburger-btn"
    :title="$t('toggleSidebar')"
    :aria-label="$t('toggleSidebar')"
    @click="toggleClick"
  >
    <svg
      :class="{ 'is-active': isActive }"
      class="hamburger"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
    >
      <rect x="3" y="4" width="18" height="16" rx="3" />
      <path d="M9 4v16" />
    </svg>
  </button>
</template>

<script setup>
defineProps({
  isActive: {
    type: Boolean,
    default: false
  }
})

const emit = defineEmits(['toggleClick'])
const toggleClick = () => {
  emit('toggleClick')
}
</script>

<style scoped lang="scss">
.hamburger-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  margin-left: 10px;
  margin-right: 6px;
  border-radius: 8px;
  color: var(--regular-text-color);
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease;

  &:hover {
    background: var(--base-fill);
    color: var(--el-text-color-primary);
  }
}

.hamburger {
  display: block;
  width: 19px;
  height: 19px;
  transition: transform 0.2s ease;
}

.hamburger.is-active {
  transform: scaleX(-1);
}
</style>
