<template>
  <div class="contact-page">
    <div class="contact-toolbar">
      <el-input
        v-model="query.keyword"
        class="contact-search"
        :placeholder="$t('searchContactDesc')"
        clearable
        @keyup.enter="search"
        @clear="search"
      >
        <template #prefix>
          <Icon icon="iconoir:search" width="16" height="16" />
        </template>
      </el-input>

      <el-button class="toolbar-btn" :loading="loading" @click="load">
        <Icon icon="ion:reload" width="15" height="15" />
        <span>{{ $t('refresh') }}</span>
      </el-button>

      <el-button
        v-if="selectedIds.length > 0"
        class="toolbar-btn"
        type="danger"
        plain
        @click="removeSelected"
      >
        <Icon icon="uiw:delete" width="14" height="14" />
        <span>{{ $t('delete') }}</span>
      </el-button>

      <span class="toolbar-spacer"></span>

      <el-button class="toolbar-btn" :loading="importLoading" @click="triggerCsvImport">
        <Icon icon="mdi:file-upload-outline" width="15" height="15" />
        <span>{{ $t('importCsv') }}</span>
      </el-button>
      <input
        ref="csvInputRef"
        type="file"
        accept=".csv,text/csv,text/plain"
        class="csv-input"
        @change="onCsvSelected"
      />

      <el-button class="toolbar-btn" type="primary" @click="openAdd">
        <Icon icon="ion:add-outline" width="16" height="16" />
        <span>{{ $t('addContact') }}</span>
      </el-button>
    </div>

    <div class="contact-table">
      <el-table
        v-loading="loading"
        :data="list"
        row-key="contactId"
        height="100%"
        @selection-change="onSelectionChange"
      >
        <el-table-column type="selection" width="42" />

        <el-table-column prop="email" :label="$t('emailAccount')" min-width="220" show-overflow-tooltip>
          <template #default="{ row }">
            <span class="email-cell">{{ row.email }}</span>
          </template>
        </el-table-column>

        <el-table-column prop="name" :label="$t('contactName')" min-width="120" show-overflow-tooltip>
          <template #default="{ row }">
            <span>{{ row.name || '-' }}</span>
          </template>
        </el-table-column>

        <el-table-column prop="groupName" :label="$t('contactGroup')" min-width="120" show-overflow-tooltip>
          <template #default="{ row }">
            <el-tag v-if="row.groupName" size="small" effect="plain" disable-transitions>{{ row.groupName }}</el-tag>
            <span v-else class="muted">-</span>
          </template>
        </el-table-column>

        <el-table-column prop="remark" :label="$t('contactRemark')" min-width="180" show-overflow-tooltip>
          <template #default="{ row }">
            <span>{{ row.remark || '-' }}</span>
          </template>
        </el-table-column>

        <el-table-column prop="updateTime" :label="$t('date')" width="160" :formatter="formatUpdateTime" show-overflow-tooltip />

        <el-table-column :label="$t('action')" width="104" fixed="right">
          <template #default="{ row }">
            <div class="row-actions">
              <el-tooltip :content="$t('editContact')" placement="top" :show-after="350">
                <button type="button" class="row-btn" :aria-label="$t('editContact')" @click="openEdit(row)">
                  <Icon icon="bi:pen" width="15" height="15" />
                </button>
              </el-tooltip>
              <el-tooltip :content="$t('delete')" placement="top" :show-after="350">
                <button type="button" class="row-btn is-danger" :aria-label="$t('delete')" @click="removeOne(row)">
                  <Icon icon="uiw:delete" width="14" height="14" />
                </button>
              </el-tooltip>
            </div>
          </template>
        </el-table-column>

        <template #empty>
          <el-empty :image-size="90" :description="$t('noContacts')" />
        </template>
      </el-table>
    </div>

    <div class="contact-footer" v-if="total > query.size">
      <el-pagination
        background
        layout="total, prev, pager, next"
        :total="total"
        :current-page="query.page"
        :page-size="query.size"
        @current-change="changePage"
      />
    </div>

    <el-dialog
      v-model="showDialog"
      class="contact-dialog"
      :title="form.contactId ? $t('editContact') : $t('addContact')"
      destroy-on-close
    >
      <el-form ref="formRef" :model="form" :rules="rules" label-position="top" @submit.prevent>
        <el-form-item :label="$t('emailAccount')" prop="email">
          <el-input v-model="form.email" :placeholder="$t('emailAccount')" autocomplete="off" />
        </el-form-item>
        <el-form-item :label="$t('contactName')" prop="name">
          <el-input v-model="form.name" :placeholder="$t('contactName')" maxlength="60" autocomplete="off" />
        </el-form-item>
        <el-form-item :label="$t('contactGroup')" prop="groupName">
          <el-input v-model="form.groupName" :placeholder="$t('contactGroup')" maxlength="40" autocomplete="off" />
        </el-form-item>
        <el-form-item :label="$t('contactRemark')" prop="remark">
          <el-input
            v-model="form.remark"
            type="textarea"
            :rows="3"
            :placeholder="$t('contactRemark')"
            maxlength="200"
            show-word-limit
          />
        </el-form-item>
      </el-form>

      <template #footer>
        <el-button @click="showDialog = false">{{ $t('cancel') }}</el-button>
        <el-button type="primary" :loading="saving" @click="save">{{ $t('save') }}</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { defineOptions, nextTick, onActivated, reactive, ref } from "vue";
import { Icon } from "@iconify/vue";
import { useI18n } from "vue-i18n";
import { ElMessage, ElMessageBox } from "element-plus";
import { contactAdd, contactDelete, contactPage, contactUpdate, contactImport } from "@/request/contact.js";
import { isEmail } from "@/utils/verify-utils.js";
import { tzDayjs } from "@/utils/day.js";

defineOptions({
  name: 'contact'
})

const { t } = useI18n()
const query = reactive({
  keyword: '',
  page: 1,
  size: 20
})
const list = ref([])
const total = ref(0)
const loading = ref(false)
const saving = ref(false)
const showDialog = ref(false)
const formRef = ref(null)
const selectedIds = ref([])
const csvInputRef = ref(null)
const importLoading = ref(false)
let activated = false

const form = reactive({
  contactId: 0,
  email: '',
  name: '',
  groupName: '',
  remark: ''
})

const rules = {
  email: [
    { required: true, message: t('contactEmailEmptyMsg'), trigger: 'blur' },
    {
      validator: (rule, value, callback) => {
        const email = String(value || '').trim()
        if (!email) {
          callback(new Error(t('contactEmailEmptyMsg')))
          return
        }
        if (!isEmail(email)) {
          callback(new Error(t('contactEmailInvalidMsg')))
          return
        }
        callback()
      },
      trigger: 'blur'
    }
  ]
}

load()

onActivated(() => {
  if (!activated) {
    activated = true
    return
  }
  load()
})

async function load() {
  loading.value = true
  try {    const data = await contactPage({
      page: query.page,
      size: query.size,
      keyword: query.keyword.trim()
    })
    list.value = Array.isArray(data?.list) ? data.list : []
    total.value = Number(data?.total) || 0

    if (list.value.length === 0 && query.page > 1) {
      // 当前页被删空时直接跳到最后一页，避免逐页回退。
      query.page = Math.max(1, Math.ceil(total.value / query.size))
      await load()
    }
  } catch (e) {
    console.error(e)
  } finally {
    loading.value = false
  }
}

function search() {
  query.page = 1
  load()
}

function changePage(page) {
  query.page = page
  load()
}

function formatUpdateTime(row, column, value) {
  return value ? tzDayjs(value).format('YYYY-MM-DD HH:mm') : ''
}

function onSelectionChange(rows) {
  selectedIds.value = rows.map(row => row.contactId)
}

function resetForm() {
  form.contactId = 0
  form.email = ''
  form.name = ''
  form.groupName = ''
  form.remark = ''
}

function openAdd() {
  resetForm()
  showDialog.value = true
  nextTick(() => formRef.value?.clearValidate())
}

function openEdit(row) {
  form.contactId = row.contactId
  form.email = row.email || ''
  form.name = row.name || ''
  form.groupName = row.groupName || ''
  form.remark = row.remark || ''
  showDialog.value = true
  nextTick(() => formRef.value?.clearValidate())
}

async function save() {
  if (saving.value) return

  const valid = await formRef.value?.validate().catch(() => false)
  if (!valid) return

  const payload = {
    email: form.email.trim(),
    name: form.name.trim(),
    groupName: form.groupName.trim(),
    remark: form.remark.trim()
  }

  saving.value = true
  try {
    if (form.contactId) {
      await contactUpdate({ ...payload, contactId: form.contactId })
    } else {
      await contactAdd(payload)
      query.page = 1
    }
    ElMessage({
      message: t('saveSuccessMsg'),
      type: 'success',
      plain: true
    })
    showDialog.value = false
    await load()
  } catch (e) {
    console.error(e)
  } finally {
    saving.value = false
  }
}

function removeOne(row) {
  ElMessageBox.confirm(t('delContactConfirm'), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    type: 'warning'
  }).then(async () => {
    try {
      await contactDelete(String(row.contactId))
      ElMessage({
        message: t('delSuccessMsg'),
        type: 'success',
        plain: true
      })
      await load()
    } catch (e) {
      console.error(e)
    }
  }).catch(() => {
  })
}

function removeSelected() {
  const ids = [...selectedIds.value]
  if (ids.length === 0) return

  ElMessageBox.confirm(t('delContactsConfirm'), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    type: 'warning'
  }).then(async () => {
    try {
      await contactDelete(ids.join(','))
      ElMessage({
        message: t('delSuccessMsg'),
        type: 'success',
        plain: true
      })
      selectedIds.value = []
      await load()
    } catch (e) {
      console.error(e)
    }
  }).catch(() => {
  })
}

function triggerCsvImport() {
  csvInputRef.value?.click()
}

async function onCsvSelected(event) {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (!file) return

  importLoading.value = true
  try {
    const text = await readCsvFile(file)
    const list = parseContactsCsv(text)
    if (list.length === 0) {
      ElMessage({ message: t('importCsvEmpty'), type: 'warning', plain: true })
      return
    }

    await contactImport(list.slice(0, 500))
    ElMessage({
      message: t('importCsvSuccess', { count: Math.min(list.length, 500) }),
      type: 'success',
      plain: true
    })
    await load()
  } catch (e) {
    console.error(e)
    ElMessage({ message: e?.message || t('importCsvFail'), type: 'error', plain: true })
  } finally {
    importLoading.value = false
  }
}

// 支持 UTF-8 与带 BOM 的 CSV；GBK 编码的中文姓名这里不做转码。
function readCsvFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      let text = String(reader.result || '')
      if (text.charCodeAt(0) === 0xFEFF) {
        text = text.slice(1)
      }
      resolve(text)
    }
    reader.onerror = () => reject(reader.error)
    reader.readAsText(file, 'utf-8')
  })
}

function parseCsvRows(text) {
  const rows = []
  let row = []
  let field = ''
  let inQuotes = false

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"'
          i++
        } else {
          inQuotes = false
        }
      } else {
        field += ch
      }
      continue
    }

    if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      row.push(field)
      field = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') {
        i++
      }
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else {
      field += ch
    }
  }

  if (field || row.length > 0) {
    row.push(field)
    rows.push(row)
  }

  return rows.filter(item => item.some(cell => String(cell).trim()))
}

const EMAIL_HEADERS = ['email', 'e-mail', 'mail', '邮箱', '邮件地址', '地址']
const NAME_HEADERS = ['name', '姓名', '名字', '昵称']
const GROUP_HEADERS = ['group', 'groupname', '分组', '组']

function parseContactsCsv(text) {
  const rows = parseCsvRows(text)
  if (rows.length === 0) {
    return []
  }

  const header = rows[0].map(cell => String(cell).trim().toLowerCase())
  const hasHeader = header.some(cell => EMAIL_HEADERS.includes(cell))
  const emailIndex = hasHeader ? header.findIndex(cell => EMAIL_HEADERS.includes(cell)) : 0
  const nameIndex = hasHeader ? header.findIndex(cell => NAME_HEADERS.includes(cell)) : 1
  const groupIndex = hasHeader ? header.findIndex(cell => GROUP_HEADERS.includes(cell)) : 2
  const dataRows = hasHeader ? rows.slice(1) : rows

  const seen = new Set()
  const contacts = []
  for (const row of dataRows) {
    let email = ''
    if (emailIndex >= 0 && isEmail(String(row[emailIndex] || '').trim())) {
      email = String(row[emailIndex]).trim()
    } else {
      email = row.map(cell => String(cell).trim()).find(cell => isEmail(cell)) || ''
    }
    if (!email) continue

    const key = email.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)

    contacts.push({
      email,
      name: nameIndex >= 0 ? String(row[nameIndex] || '').trim().slice(0, 60) : '',
      groupName: groupIndex >= 0 ? String(row[groupIndex] || '').trim().slice(0, 40) : ''
    })
  }

  return contacts
}
</script>

<style lang="scss" scoped>
.contact-page {
  display: flex;
  flex-direction: column;
  height: 100%;
  padding: 14px 18px 16px;
  gap: 12px;
  overflow: hidden;
  background: var(--el-bg-color);

  @media (max-width: 767px) {
    padding: 10px 12px 12px;
    gap: 10px;
  }
}

.contact-toolbar {
  flex: none;
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;

  .contact-search {
    flex: 1 1 200px;
    max-width: 320px;
    min-width: 140px;
  }

  .toolbar-spacer {
    flex: 1 1 auto;
  }

  @media (max-width: 767px) {
    .contact-search {
      flex: 1 1 100%;
      max-width: none;
      order: -1;
    }

    .toolbar-spacer {
      display: none;
    }
  }
}

.toolbar-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.contact-table {
  flex: 1;
  min-height: 0;  border: 1px solid var(--light-border-color);
  border-radius: 12px;
  overflow: hidden;

  :deep(.el-table) {
    --el-table-border-color: var(--light-border-color);
    background: var(--el-bg-color);
  }

  :deep(.el-table__header th) {
    background: var(--surface-subtle);
    color: var(--regular-text-color);
    font-weight: 600;
  }

  :deep(.el-table__row) {
    height: 46px;
  }
}

.contact-footer {
  flex: none;
  display: flex;
  justify-content: flex-end;
}

.csv-input {
  display: none;
}

.email-cell {
  font-weight: 500;
  color: var(--el-text-color-primary);
}

.muted {
  color: var(--secondary-text-color);
}

.row-actions {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.row-btn {
  width: 26px;
  height: 26px;
  border-radius: 7px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--regular-text-color);
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease;

  &:hover {
    background: var(--base-fill);
    color: var(--el-color-primary);
  }

  &.is-danger:hover {
    background: rgba(239, 68, 68, 0.1);
    color: #ef4444;
  }
}

:global(.contact-dialog) {
  width: 460px;

  @media (max-width: 540px) {
    width: calc(100% - 24px) !important;
  }
}
</style>
