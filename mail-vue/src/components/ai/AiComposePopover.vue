<template>
  <div v-if="visible" class="ai-compose">
    <div class="ai-compose-head">
      <div class="ai-compose-title">
        <Icon icon="mdi:creation" width="16" height="16" />
        <span>{{ $t('aiComposeTitle') }}</span>
      </div>
      <button type="button" class="ai-compose-close" @click="$emit('close')" :aria-label="$t('close')">
        <Icon icon="mdi:close" width="16" height="16" />
      </button>
    </div>

    <div class="ai-compose-source">
      {{ selection ? $t('aiComposeSelection') : $t('aiComposeWhole') }}
    </div>

    <div class="ai-compose-modes">
      <button
        v-for="item in modes"
        :key="item.value"
        type="button"
        class="ai-mode-btn"
        :class="{ active: mode === item.value }"
        :disabled="loading"
        @click="run(item.value)"
      >
        {{ $t(item.label) }}
      </button>
    </div>

    <div v-if="mode === 'tone'" class="ai-compose-extra">
      <el-select v-model="tone" size="small" style="width: 130px" @change="run('tone')">
        <el-option :label="$t('aiToneFormal')" value="formal" />
        <el-option :label="$t('aiToneFriendly')" value="friendly" />
        <el-option :label="$t('aiToneConcise')" value="concise" />
      </el-select>
    </div>

    <div class="ai-compose-preview">
      <p v-if="text" class="ai-compose-text">{{ text }}<span v-if="loading" class="ai-cursor"></span></p>
      <div v-else-if="loading" class="ai-compose-skeleton"><span></span><span></span><span></span></div>
      <div v-else class="ai-compose-placeholder">{{ $t('aiComposePlaceholder') }}</div>
      <p v-if="error" class="ai-compose-error">{{ error }}</p>
    </div>

    <div class="ai-compose-actions">
      <button type="button" class="ai-btn" :disabled="!text || loading" @click="apply(true)">{{ $t('aiReplaceSelection') }}</button>
      <button type="button" class="ai-btn" :disabled="!text || loading" @click="apply(false)">{{ $t('aiInsertBelow') }}</button>
      <button type="button" class="ai-btn ghost" :disabled="!text" @click="copyText">{{ $t('copy') }}</button>
      <span class="flex-1"></span>
      <span class="ai-compose-tip">{{ $t('aiComposeUndoTip') }}</span>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { Icon } from '@iconify/vue'
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import { aiStream } from '@/request/ai-stream.js'

const props = defineProps({
  visible: { type: Boolean, default: false },
  source: { type: String, default: '' },
  selection: { type: String, default: '' }
})

const emit = defineEmits(['close', 'apply'])

const { t, locale } = useI18n()

const modes = [
  { value: 'polish', label: 'aiModePolish' },
  { value: 'expand', label: 'aiModeExpand' },
  { value: 'shorten', label: 'aiModeShorten' },
  { value: 'tone', label: 'aiModeTone' },
  { value: 'translate', label: 'aiModeTranslate' }
]

const mode = ref('polish')
const tone = ref('formal')
const text = ref('')
const loading = ref(false)
const error = ref('')

let controller = null

const targetLang = computed(() => (String(locale.value).startsWith('zh') ? 'en' : 'zh-CN'))

function abort() {
  controller?.abort()
  controller = null
  loading.value = false
}

async function run(nextMode) {
  mode.value = nextMode
  if (!props.source.trim() || loading.value) return
  abort()
  controller = new AbortController()
  text.value = ''
  error.value = ''
  loading.value = true

  await aiStream('/ai/compose', {
    mode: nextMode,
    content: props.source,
    tone: tone.value,
    targetLang: targetLang.value
  }, {
    signal: controller.signal,
    onDelta: delta => { text.value += delta },
    onDone: () => { loading.value = false },
    onError: e => {
      loading.value = false
      error.value = e?.message || t('aiUnavailable')
    }
  })
}

function apply(replace) {
  if (!text.value.trim()) return
  emit('apply', { text: text.value.trim(), replace })
}

async function copyText() {
  try {
    await navigator.clipboard.writeText(text.value)
    ElMessage({ message: t('copySuccessMsg'), type: 'success', plain: true })
  } catch (e) {
    console.error(e)
  }
}

watch(() => props.visible, value => {
  if (!value) {
    abort()
    text.value = ''
    error.value = ''
    mode.value = 'polish'
  }
})

onBeforeUnmount(abort)
</script>

<style scoped lang="scss">
.ai-compose {
  position: fixed;
  right: 24px;
  bottom: 24px;
  z-index: 3000;
  width: min(460px, calc(100vw - 32px));
  max-height: 62vh;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 14px;
  border-radius: 12px;
  border: 1px solid var(--light-border-color);
  background: var(--el-bg-color);
  box-shadow: var(--shadow-elevated, 0 12px 32px rgba(0, 0, 0, 0.18));
}

.ai-compose-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.ai-compose-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13.5px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}

.ai-compose-close {
  border: none;
  background: transparent;
  color: var(--el-text-color-secondary);
  cursor: pointer;
  padding: 2px;
}

.ai-compose-source {
  font-size: 11.5px;
  color: var(--el-text-color-secondary);
}

.ai-compose-modes {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.ai-mode-btn {
  height: 26px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px solid var(--light-border-color);
  background: transparent;
  color: var(--el-text-color-primary);
  font-size: 12px;
  cursor: pointer;

  &.active,
  &:hover:not(:disabled) {
    border-color: var(--el-color-primary);
    color: var(--el-color-primary);
    background: color-mix(in srgb, var(--el-color-primary) 8%, transparent);
  }

  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
}

.ai-compose-preview {
  flex: 1;
  min-height: 96px;
  max-height: 30vh;
  overflow: auto;
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--el-fill-color-lighter);
  font-size: 12.5px;
  line-height: 1.7;
}

.ai-compose-text {
  margin: 0;
  white-space: pre-wrap;
  color: var(--el-text-color-primary);
}

.ai-compose-placeholder {
  color: var(--el-text-color-secondary);
}

.ai-compose-error {
  margin: 6px 0 0;
  color: var(--el-color-danger);
  font-size: 12px;
}

.ai-compose-skeleton {
  display: flex;
  gap: 6px;

  span {
    flex: 1;
    height: 8px;
    border-radius: 4px;
    background: linear-gradient(90deg, var(--el-fill-color), var(--el-fill-color-light), var(--el-fill-color));
    background-size: 200% 100%;
    animation: ai-shimmer 1.2s infinite;
  }
}

@keyframes ai-shimmer {
  to {
    background-position: -200% 0;
  }
}

.ai-cursor {
  display: inline-block;
  width: 6px;
  height: 13px;
  margin-left: 2px;
  vertical-align: -2px;
  background: var(--el-color-primary);
  animation: ai-blink 1s steps(2, start) infinite;
}

@keyframes ai-blink {
  to {
    visibility: hidden;
  }
}

.ai-compose-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.ai-btn {
  height: 28px;
  padding: 0 10px;
  border-radius: 7px;
  border: 1px solid var(--light-border-color);
  background: transparent;
  color: var(--el-text-color-primary);
  font-size: 12.5px;
  cursor: pointer;

  &:hover:not(:disabled) {
    border-color: var(--el-color-primary);
    color: var(--el-color-primary);
  }

  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
}

.ai-btn.ghost {
  border-color: transparent;
  color: var(--el-text-color-secondary);
}

.flex-1 {
  flex: 1;
}

.ai-compose-tip {
  font-size: 11px;
  color: var(--el-text-color-secondary);
}
</style>
