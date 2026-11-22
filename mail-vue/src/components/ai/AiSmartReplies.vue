<template>
  <div v-if="visible" class="ai-replies">
    <div class="ai-replies-head">
      <button type="button" class="ai-replies-trigger" :disabled="loading" @click="load">
        <Icon icon="mdi:creation" width="14" height="14" />
        <span>{{ loading ? $t('aiRepliesLoading') : (replies.length ? $t('aiRepliesRegenerate') : $t('aiSmartReplies')) }}</span>
      </button>
      <span v-if="!replies.length && !loading" class="ai-replies-hint">{{ $t('aiSmartRepliesHint') }}</span>
    </div>

    <div v-if="replies.length" class="ai-replies-chips">
      <button
        v-for="(reply, index) in replies"
        :key="index"
        type="button"
        class="ai-reply-chip"
        :title="reply"
        @click="$emit('use', reply)"
      >
        {{ reply }}
      </button>
    </div>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { Icon } from '@iconify/vue'
import { useI18n } from 'vue-i18n'
import { useAiStore } from '@/store/ai.js'
import { aiSmartReplies } from '@/request/ai.js'

const props = defineProps({
  email: { type: Object, default: () => ({}) }
})

defineEmits(['use'])

const { t } = useI18n()
const aiStore = useAiStore()

const replies = ref([])
const loading = ref(false)
const failed = ref(false)

const emailId = computed(() => Number(props.email?.emailId || 0))
const visible = computed(() => aiStore.enabled && emailId.value > 0)

async function load() {
  if (loading.value || !emailId.value) return
  loading.value = true
  failed.value = false
  try {
    const data = await aiSmartReplies({ emailId: emailId.value })
    replies.value = Array.isArray(data?.replies) ? data.replies.slice(0, 3) : []
    if (!replies.value.length) {
      failed.value = true
    }
  } catch (e) {
    failed.value = true
    replies.value = []
  } finally {
    loading.value = false
  }
}

watch(emailId, () => {
  replies.value = []
  failed.value = false
})
</script>

<style scoped lang="scss">
.ai-replies {
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px dashed var(--light-border-color);
}

.ai-replies-head {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.ai-replies-trigger {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 28px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--el-color-primary) 40%, transparent);
  background: color-mix(in srgb, var(--el-color-primary) 8%, transparent);
  color: var(--el-color-primary);
  font-size: 12.5px;
  cursor: pointer;

  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
}

.ai-replies-hint {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.ai-replies-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 10px;
}

.ai-reply-chip {
  max-width: 100%;
  padding: 6px 12px;
  border-radius: 14px;
  border: 1px solid var(--light-border-color);
  background: var(--el-fill-color-lighter);
  color: var(--el-text-color-primary);
  font-size: 12.5px;
  line-height: 1.5;
  text-align: left;
  cursor: pointer;
  transition: border-color 150ms ease, color 150ms ease;

  &:hover {
    border-color: var(--el-color-primary);
    color: var(--el-color-primary);
  }
}
</style>
