<template>
  <el-dialog
    :model-value="modelValue"
    :title="mode === 'folder' ? $t('moveToFolder') : $t('assignLabels')"
    width="420"
    append-to-body
    @update:model-value="emit('update:modelValue', $event)"
    @open="onOpen"
  >
    <div class="picker">
      <template v-if="mode === 'label'">
        <div class="hint" v-if="!labelStore.tags.length">
          {{ $t('noLabels') }}
        </div>
        <el-checkbox-group v-model="checked" class="check-list" v-else>
          <el-checkbox
            v-for="item in labelStore.tags"
            :key="item.labelId"
            :value="item.labelId"
            class="check-item"
          >
            <span class="dot" :style="{ background: item.color || 'var(--el-color-primary)' }"></span>
            <span class="name">{{ item.name }}</span>
          </el-checkbox>
        </el-checkbox-group>
      </template>

      <template v-else>
        <el-radio-group v-model="folderId" class="check-list">
          <el-radio :value="0" class="check-item">{{ $t('noFolder') }}</el-radio>
          <el-radio v-for="item in labelStore.folders" :key="item.labelId" :value="item.labelId" class="check-item">
            <span class="dot" :style="{ background: item.color || 'var(--el-color-warning)' }"></span>
            <span class="name">{{ item.name }}</span>
          </el-radio>
        </el-radio-group>
        <div class="hint" v-if="!labelStore.folders.length">
          {{ $t('noFolders') }}
        </div>
      </template>
    </div>

    <template #footer>
      <el-button @click="close">{{ $t('cancel') }}</el-button>
      <template v-if="mode === 'label'">
        <el-button :disabled="!checked.length" :loading="loading === 'remove'" @click="submit('remove')">
          {{ $t('removeLabels') }}
        </el-button>
        <el-button type="primary" :disabled="!checked.length" :loading="loading === 'add'" @click="submit('add')">
          {{ $t('applyLabels') }}
        </el-button>
      </template>
      <el-button v-else type="primary" :loading="loading === 'folder'" @click="submitFolder">
        {{ $t('confirm') }}
      </el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import { useLabelStore } from '@/store/label.js'
import { useEmailStore } from '@/store/email.js'
import { labelAssign, labelSetFolder } from '@/request/label.js'

const props = defineProps({
  modelValue: {
    type: Boolean,
    default: false
  },
  mode: {
    type: String,
    default: 'label'
  },
  // { emailIds: [], threadKeys: [] }
  target: {
    type: Object,
    default: () => ({ emailIds: [], threadKeys: [] })
  }
})

const emit = defineEmits(['update:modelValue', 'done'])

const { t } = useI18n()
const labelStore = useLabelStore()
const emailStore = useEmailStore()

const checked = ref([])
const folderId = ref(0)
const loading = ref('')

function onOpen() {
  checked.value = []
  folderId.value = 0
  labelStore.refresh()
}

function close() {
  emit('update:modelValue', false)
}

function payload() {
  const target = props.target || {}
  const data = {}
  if (target.emailIds?.length) data.emailIds = target.emailIds
  if (target.threadKeys?.length) data.threadKeys = target.threadKeys
  return data
}

async function submit(action) {
  if (loading.value) return
  loading.value = action
  try {
    await labelAssign({ ...payload(), labelIds: checked.value, action })
    emailStore.refreshUnread()
    labelStore.refresh(true)
    emit('done', { mode: 'label', action, labelIds: [...checked.value] })
    ElMessage({ message: t('labelAssigned'), type: 'success', plain: true })
    close()
  } finally {
    loading.value = ''
  }
}

async function submitFolder() {
  if (loading.value) return
  loading.value = 'folder'
  try {
    await labelSetFolder({ ...payload(), labelId: folderId.value })
    labelStore.refresh(true)
    emit('done', { mode: 'folder', labelId: folderId.value })
    ElMessage({ message: t('folderMoved'), type: 'success', plain: true })
    close()
  } finally {
    loading.value = ''
  }
}
</script>

<style scoped lang="scss">
.picker {
  min-height: 120px;
  max-height: 50vh;
  overflow: auto;
}

.check-list {
  display: flex;
  flex-direction: column;
  gap: 2px;

  .check-item {
    display: flex;
    align-items: center;
    height: 32px;
    margin-right: 0;
  }
}

.dot {
  display: inline-block;
  width: 9px;
  height: 9px;
  border-radius: 50%;
  margin-right: 7px;
  vertical-align: middle;
}

.name {
  font-size: 13.5px;
}

.hint {
  font-size: 13px;
  color: var(--secondary-text-color);
  padding: 8px 0;
}
</style>
