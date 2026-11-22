<template>
  <el-dialog
    :model-value="modelValue"
    :title="$t('labelManage')"
    width="520"
    top="10vh"
    @update:model-value="emit('update:modelValue', $event)"
    @open="onOpen"
  >
    <div class="label-manage">
      <section class="manage-group">
        <div class="group-head">
          <span class="group-title">
            <Icon icon="mdi:label-outline" width="16" height="16" />
            {{ $t('labels') }}
          </span>
          <el-button size="small" plain type="primary" @click="openEditor(0)">
            {{ $t('addLabel') }}
          </el-button>
        </div>
        <div class="label-rows" v-if="labelStore.tags.length">
          <div class="label-row" v-for="item in labelStore.tags" :key="item.labelId">
            <span class="dot" :style="{ background: item.color || 'var(--el-color-primary)' }"></span>
            <span class="name">{{ item.name }}</span>
            <span class="count">{{ item.total }}</span>
            <el-button link type="primary" @click="openEditor(item)">{{ $t('editLabel') }}</el-button>
            <el-button link type="danger" @click="remove(item)">{{ $t('delete') }}</el-button>
          </div>
        </div>
        <div class="empty" v-else>{{ $t('noLabels') }}</div>
      </section>

      <section class="manage-group">
        <div class="group-head">
          <span class="group-title">
            <Icon icon="mdi:folder-outline" width="16" height="16" />
            {{ $t('folders') }}
          </span>
          <el-button size="small" plain type="primary" @click="openEditor(1)">
            {{ $t('addFolder') }}
          </el-button>
        </div>
        <div class="label-rows" v-if="labelStore.folders.length">
          <div class="label-row" v-for="item in labelStore.folders" :key="item.labelId">
            <span class="dot" :style="{ background: item.color || 'var(--el-color-warning)' }"></span>
            <span class="name">{{ item.name }}</span>
            <span class="count">{{ item.total }}</span>
            <el-button link type="primary" @click="openEditor(item)">{{ $t('editLabel') }}</el-button>
            <el-button link type="danger" @click="remove(item)">{{ $t('delete') }}</el-button>
          </div>
        </div>
        <div class="empty" v-else>{{ $t('noFolders') }}</div>
      </section>
    </div>

    <el-dialog
      :model-value="editorShow"
      :title="form.labelId ? $t('editLabel') : (form.type === 1 ? $t('addFolder') : $t('addLabel'))"
      width="380"
      append-to-body
      @update:model-value="editorShow = $event"
    >
      <div class="editor">
        <el-input
          v-model="form.name"
          :placeholder="$t('labelName')"
          maxlength="40"
          show-word-limit
          @keyup.enter="save"
        />
        <div class="color-row">
          <span class="color-label">{{ $t('labelColor') }}</span>
          <div class="colors">
            <button
              v-for="color in colors"
              :key="color"
              type="button"
              class="color-dot"
              :class="{ 'is-active': form.color === color }"
              :style="{ background: color }"
              @click="form.color = color"
            ></button>
          </div>
        </div>
      </div>
      <template #footer>
        <el-button @click="editorShow = false">{{ $t('cancel') }}</el-button>
        <el-button type="primary" :loading="saving" @click="save">{{ $t('save') }}</el-button>
      </template>
    </el-dialog>
  </el-dialog>
</template>

<script setup>
import { reactive, ref } from 'vue'
import { Icon } from '@iconify/vue'
import { useI18n } from 'vue-i18n'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useLabelStore } from '@/store/label.js'
import { labelDelete, labelSave } from '@/request/label.js'

const props = defineProps({
  modelValue: {
    type: Boolean,
    default: false
  }
})

const emit = defineEmits(['update:modelValue', 'changed'])

const { t } = useI18n()
const labelStore = useLabelStore()

const colors = ['#5b7cfa', '#22c55e', '#f59e0b', '#ef4444', '#a855f7', '#0ea5e9', '#64748b', '#db2777']
const editorShow = ref(false)
const saving = ref(false)
const form = reactive({
  labelId: 0,
  name: '',
  type: 0,
  color: colors[0]
})

function onOpen() {
  labelStore.refresh(true)
}

function openEditor(item) {
  if (item && typeof item === 'object') {
    form.labelId = item.labelId
    form.name = item.name
    form.type = item.type
    form.color = item.color || colors[0]
  } else {
    form.labelId = 0
    form.name = ''
    form.type = Number(item) === 1 ? 1 : 0
    form.color = form.type === 1 ? colors[2] : colors[0]
  }
  editorShow.value = true
}

async function save() {
  if (saving.value) return
  if (!form.name.trim()) {
    ElMessage({ message: t('labelNameRequired'), type: 'error', plain: true })
    return
  }

  saving.value = true
  try {
    await labelSave({
      labelId: form.labelId,
      name: form.name.trim(),
      type: form.type,
      color: form.color
    })
    editorShow.value = false
    await labelStore.refresh(true)
    emit('changed')
    ElMessage({ message: t('labelSaved'), type: 'success', plain: true })
  } finally {
    saving.value = false
  }
}

function remove(item) {
  ElMessageBox.confirm(t('labelDeleteConfirm'), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    type: 'warning'
  }).then(async () => {
    await labelDelete(item.labelId)
    await labelStore.refresh(true)
    emit('changed')
    ElMessage({ message: t('labelDeleted'), type: 'success', plain: true })
  }).catch(() => {})
}
</script>

<style scoped lang="scss">
.label-manage {
  display: flex;
  flex-direction: column;
  gap: 18px;
  min-height: 200px;
}

.manage-group {
  .group-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 8px;
  }

  .group-title {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 13px;
    font-weight: 600;
    color: var(--el-text-color-primary);
  }
}

.label-rows {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.label-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  border-radius: 8px;

  &:hover {
    background: var(--el-fill-color-light);
  }

  .dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    flex-shrink: 0;
  }

  .name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 13.5px;
  }

  .count {
    font-size: 12px;
    color: var(--secondary-text-color);
    font-variant-numeric: tabular-nums;
  }
}

.empty {
  font-size: 13px;
  color: var(--secondary-text-color);
  padding: 6px 8px;
}

.editor {
  display: flex;
  flex-direction: column;
  gap: 16px;

  .color-row {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .color-label {
    font-size: 13px;
    color: var(--secondary-text-color);
  }

  .colors {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }

  .color-dot {
    width: 20px;
    height: 20px;
    border-radius: 50%;
    border: 2px solid transparent;
    cursor: pointer;
    padding: 0;

    &.is-active {
      border-color: var(--el-text-color-primary);
      box-shadow: 0 0 0 2px var(--el-bg-color) inset;
    }
  }
}
</style>
