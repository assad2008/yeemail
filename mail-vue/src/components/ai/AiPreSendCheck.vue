<template>
  <el-dialog
    :model-value="visible"
    :title="$t('aiPreSendCheck')"
    width="460px"
    class="ai-check-dialog"
    @close="$emit('close')"
  >
    <div v-if="loading" class="ai-check-loading">
      <span class="ai-check-spinner"></span>
      <span>{{ $t('aiCheckLoading') }}</span>
    </div>

    <template v-else>
      <div v-if="!issues.length" class="ai-check-clean">
        <Icon icon="mdi:check-decagram" width="20" height="20" />
        <span>{{ $t('aiCheckClean') }}</span>
      </div>

      <ul v-else class="ai-check-list">
        <li
          v-for="(issue, index) in issues"
          :key="index"
          class="ai-check-item"
          :class="issue.severity"
        >
          <Icon
            :icon="issue.severity === 'error' ? 'mdi:alert-circle' : 'mdi:alert'"
            width="16"
            height="16"
          />
          <span>{{ issueText(issue) }}</span>
        </li>
      </ul>

      <p v-if="degraded" class="ai-check-degraded">{{ $t('aiCheckDegraded') }}</p>
      <p v-if="error" class="ai-check-error">{{ error }}</p>
    </template>

    <template #footer>
      <el-button @click="$emit('close')">{{ $t('aiCheckClose') }}</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { ref, watch } from 'vue'
import { Icon } from '@iconify/vue'
import { useI18n } from 'vue-i18n'
import { aiPreSendCheck } from '@/request/ai.js'

const { t } = useI18n()

const props = defineProps({
  visible: { type: Boolean, default: false },
  subject: { type: String, default: '' },
  content: { type: String, default: '' },
  attachments: { type: Array, default: () => [] },
  recipients: { type: Array, default: () => [] }
})

defineEmits(['close'])

const loading = ref(false)
const issues = ref([])
const degraded = ref(false)
const error = ref('')

function issueText(issue) {
  const codes = {
    emptySubject: 'aiCheckEmptySubject',
    emptyBody: 'aiCheckEmptyBody',
    noRecipient: 'aiCheckNoRecipient',
    missingAttachment: 'aiCheckMissingAttachment',
    placeholder: 'aiCheckPlaceholder',
    sensitive: 'aiCheckSensitive',
    emptySubjectLine: 'aiCheckEmptySubject'
  }
  if (issue.code && codes[issue.code]) {
    return t(codes[issue.code])
  }
  return issue.message || ''
}

async function check() {
  if (!props.visible) return
  loading.value = true
  issues.value = []
  degraded.value = false
  error.value = ''

  try {
    const data = await aiPreSendCheck({
      subject: props.subject,
      content: props.content,
      attachments: (props.attachments || []).map(item => ({ filename: item?.filename || '' })),
      recipients: props.recipients || []
    })
    issues.value = Array.isArray(data?.issues) ? data.issues : []
    degraded.value = Boolean(data?.degraded)
  } catch (e) {
    error.value = e?.message || String(e)
  } finally {
    loading.value = false
  }
}

watch(() => props.visible, value => {
  if (value) {
    check()
  }
})
</script>

<style scoped lang="scss">
.ai-check-loading {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 14px 0;
  color: var(--el-text-color-secondary);
}

.ai-check-spinner {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  border: 2px solid var(--el-fill-color);
  border-top-color: var(--el-color-primary);
  animation: ai-spin 0.8s linear infinite;
}

@keyframes ai-spin {
  to {
    transform: rotate(360deg);
  }
}

.ai-check-clean {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 0;
  color: var(--el-color-success);
}

.ai-check-list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.ai-check-item {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 8px 10px;
  border-radius: 8px;
  font-size: 12.5px;
  line-height: 1.5;
  background: var(--el-fill-color-lighter);

  &.error {
    color: var(--el-color-danger);
    background: color-mix(in srgb, var(--el-color-danger) 8%, transparent);
  }

  &.warning {
    color: var(--el-color-warning);
    background: color-mix(in srgb, var(--el-color-warning) 10%, transparent);
  }
}

.ai-check-degraded,
.ai-check-error {
  margin: 10px 0 0;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
</style>
