<template>
  <div ref="searchRef" class="email-search">
    <div
      class="search-placeholder"
      :class="{ 'is-active': visible || savedSearchSummary }"
      @click="openSearch"
    >
      <Icon class="search-icon" icon="bytesize:search" width="16" height="16"/>
      <span class="search-placeholder-text" :class="{ 'has-search-text': savedSearchSummary }" :title="savedSearchSummary">
        {{ savedSearchSummary || t('searchMail') }}
      </span>
      <button
        v-if="savedSearchSummary"
        type="button"
        class="search-clear-btn"
        :title="t('clearSearch')"
        :aria-label="t('clearSearch')"
        @click.stop="handleReset"
      >
        <Icon icon="material-symbols-light:close-rounded" width="16" height="16" />
      </button>
    </div>

    <button
      type="button"
      class="mobile-search-button"
      :class="{ 'has-filter': savedSearchSummary }"
      :aria-label="t('searchMail')"
      :aria-expanded="visible"
      @click="openSearch"
    >
      <Icon icon="bytesize:search" width="18" height="18"/>
    </button>

    <Transition name="search-panel-fade" @after-enter="focusInputOnDesktop">
      <div v-if="visible" class="search-panel-shell" @click.stop>
        <el-card class="search-panel" shadow="always">
          <div class="search-input">
            <Icon class="panel-search-icon" icon="bytesize:search" width="16" height="16"/>
            <el-input
              ref="inputRef"
              v-model="searchText"
              autocomplete="off"
              clearable
              :placeholder="searchPlaceholder"
              @keyup.enter="handleSearch"
            />
          </div>
          <div class="ai-search-row">
            <button type="button" class="ai-search-btn" :disabled="aiParsing" @click="aiParse">
              <Icon icon="mdi:creation" width="14" height="14" />
              <span>{{ aiParsing ? t('aiSearchParsing') : t('aiSearch') }}</span>
            </button>
            <button v-if="aiStore.semanticEnabled" type="button" class="ai-search-btn" :disabled="semanticLoading" @click="aiSemantic">
              <Icon icon="mdi:vector-search" width="14" height="14" />
              <span>{{ semanticLoading ? t('aiSearchParsing') : t('aiSemantic') }}</span>
            </button>
            <span v-if="aiTags.length" class="ai-search-tags">
              <span v-for="tag in aiTags" :key="tag" class="ai-search-tag">{{ tag }}</span>
            </span>
          </div>
          <div v-if="semanticResults.length" class="ai-semantic-results">
            <div v-for="item in semanticResults" :key="item.emailId" class="ai-semantic-item" @click="openSemantic(item)">
              <div class="ai-semantic-subject">{{ item.subject || '(no subject)' }}</div>
              <div class="ai-semantic-meta">
                {{ item.name || item.sendEmail }} · {{ item.createTime }} · {{ Math.round((item.score || 0) * 100) }}%
              </div>
            </div>
          </div>
          <div class="search-content">
            <div class="search-content-title">{{ t('searchType') }}</div>
            <el-radio-group v-model="searchType" class="search-options" :aria-label="t('searchType')">
              <el-radio-button
                v-for="option in searchOptions"
                :key="option.type"
                :value="option.type"
              >
                {{ option.label }}
              </el-radio-button>
            </el-radio-group>
            <div class="search-date-range">
              <div class="search-date-field">
                <div class="search-date-label">{{ t('searchDateFrom') }}</div>
                <el-date-picker
                  v-model="startDate"
                  type="date"
                  :editable="false"
                  value-format="YYYY-MM-DD"
                  :placeholder="t('searchStartDate')"
                />
              </div>
              <div class="search-date-field">
                <div class="search-date-label">{{ t('searchDateTo') }}</div>
                <el-date-picker
                  v-model="endDate"
                  type="date"
                  :editable="false"
                  value-format="YYYY-MM-DD"
                  :placeholder="t('searchEndDate')"
                  :disabled-date="disableEndDate"
                />
              </div>
            </div>

            <div class="search-content-title">{{ t('advancedSearch') }}</div>
            <div class="search-filters">
              <el-check-tag :checked="unreadOnly" @change="unreadOnly = $event">{{ t('searchUnreadOnly') }}</el-check-tag>
              <el-check-tag :checked="starredOnly" @change="starredOnly = $event">{{ t('searchStarredOnly') }}</el-check-tag>
              <el-check-tag :checked="hasAtt" @change="hasAtt = $event">{{ t('searchHasAttachment') }}</el-check-tag>
              <el-input
                v-model="domain"
                class="domain-input"
                clearable
                :placeholder="`${t('senderDomain')}：${t('senderDomainPlaceholder')}`"
                @keyup.enter="handleSearch"
              />
            </div>

            <div class="search-saved">
              <div class="saved-head">
                <span>{{ t('savedSearches') }}</span>
                <el-button link type="primary" size="small" @click="saveCurrentSearch">{{ t('saveSearch') }}</el-button>
              </div>
              <div class="saved-list" v-if="savedSearches.length">
                <span class="saved-item" v-for="item in savedSearches" :key="item.id" @click="applySaved(item)">
                  <span class="saved-name">{{ item.name }}</span>
                  <button type="button" class="saved-del" @click.stop="removeSaved(item)" :aria-label="t('deleteSavedSearch')">
                    <Icon icon="material-symbols-light:close-rounded" width="12" height="12" />
                  </button>
                </span>
              </div>
              <div class="saved-empty" v-else>{{ t('noSavedSearches') }}</div>
            </div>
          </div>
          <div class="search-actions">
            <el-button @click="handleReset">{{ t('reset') }}</el-button>
            <el-button type="primary" @click="handleSearch">{{ t('search') }}</el-button>
          </div>
        </el-card>
      </div>
    </Transition>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Icon } from '@iconify/vue'
import { useI18n } from 'vue-i18n'
import { ElMessage, ElMessageBox } from 'element-plus'
import { aiParseSearch, aiSemanticSearch } from '@/request/ai.js'
import { useAiStore } from '@/store/ai.js'
import { emailDetail } from '@/request/email.js'
import router from '@/router'

const { t } = useI18n()
const emit = defineEmits(['search', 'reset'])
const props = defineProps({
  store: {
    type: Object,
    required: true,
  },
  searchOptions: {
    type: Array,
    required: true,
  },
})

const searchRef = ref(null)
const inputRef = ref(null)
const searchText = ref('')
const searchType = ref('subject')
const startDate = ref('')
const endDate = ref('')
const unreadOnly = ref(false)
const starredOnly = ref(false)
const hasAtt = ref(false)
const domain = ref('')
const savedSearches = ref([])
const visible = ref(false)
const selectedSearchOption = computed(() =>
  props.searchOptions.find(option => option.type === searchType.value)
)
const savedSearchSummary = computed(() => {
  const params = props.store.searchParams
  const parts = []
  const text = params.text?.trim()
  const fieldKeys = {
    subject: 'searchSummarySubject',
    content: 'searchSummaryContent',
    sender: 'searchSummarySender',
    senderAddress: 'searchSummarySenderAddress',
    recipientAddress: 'searchSummaryRecipientAddress',
  }

  if (text) {
    parts.push(`${t(fieldKeys[params.type] || fieldKeys.subject)}:${text}`)
  }
  if (params.startDate && params.endDate) {
    parts.push(`${formatSummaryDate(params.startDate)} ${t('searchSummaryRange')} ${formatSummaryDate(params.endDate)}`)
  } else if (params.startDate) {
    parts.push(`${t('searchSummaryAfter')}:${formatSummaryDate(params.startDate)}`)
  } else if (params.endDate) {
    parts.push(`${t('searchSummaryBefore')}:${formatSummaryDate(params.endDate)}`)
  }
  if (params.unreadOnly) parts.push(t('searchUnreadOnly'))
  if (params.starredOnly) parts.push(t('searchStarredOnly'))
  if (params.hasAtt) parts.push(t('searchHasAttachment'))
  if (params.domain) parts.push(`@${params.domain}`)
  return parts.join('\u00a0\u00a0')
})
const searchPlaceholder = computed(() =>
  t('searchMailBy', { field: selectedSearchOption.value?.label || t('subject') })
)

const aiParsing = ref(false)
const aiTags = ref([])
const aiStore = useAiStore()
const semanticLoading = ref(false)
const semanticResults = ref([])

async function aiSemantic() {
  const query = searchText.value.trim()
  if (!query) {
    ElMessage({ message: t('aiSearchEmpty'), type: 'warning', plain: true })
    return
  }
  if (semanticLoading.value) return

  semanticLoading.value = true
  semanticResults.value = []
  try {
    const data = await aiSemanticSearch({ query, topK: 8 })
    if (!data?.enabled) {
      ElMessage({ message: t('aiSemanticDisabled'), type: 'warning', plain: true })
      return
    }
    semanticResults.value = Array.isArray(data.results) ? data.results : []
    if (!semanticResults.value.length) {
      ElMessage({ message: t('aiSemanticEmpty'), type: 'info', plain: true })
    }
  } catch (e) {
    ElMessage({ message: e?.message || t('aiSearchFailed'), type: 'error', plain: true })
  } finally {
    semanticLoading.value = false
  }
}

async function openSemantic(item) {
  try {
    const detail = await emailDetail(item.emailId)
    props.store.contentData.email = props.store.toContentEmail(detail)
    props.store.contentData.delType = 'logic'
    props.store.contentData.showStar = true
    props.store.contentData.showReply = true
    props.store.contentData.showUnread = true
    props.store.contentData.mailbox = 'inbox'
    semanticResults.value = []
    closeSearch()
    router.push({ name: 'content', params: { mailbox: 'inbox' } })
  } catch (e) {
    ElMessage({ message: e?.message || t('notExistData'), type: 'error', plain: true })
  }
}

// 自然语言 → 筛选条件：只填充表单，不直接搜索，用户可以继续微调。
async function aiParse() {
  const query = searchText.value.trim()
  if (!query) {
    ElMessage({ message: t('aiSearchEmpty'), type: 'warning', plain: true })
    return
  }
  if (aiParsing.value) {
    return
  }

  aiParsing.value = true
  try {
    const data = await aiParseSearch({
      query,
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone
    })
    const filters = data?.filters || {}
    searchType.value = filters.searchType || 'subject'
    searchText.value = filters.text || ''
    startDate.value = filters.startDate || ''
    endDate.value = filters.endDate || ''
    unreadOnly.value = Number(filters.unreadOnly) === 1
    starredOnly.value = Number(filters.starredOnly) === 1
    hasAtt.value = Number(filters.hasAtt) === 1
    domain.value = filters.domain || ''
    aiTags.value = Array.isArray(filters.tags) ? filters.tags : []
    ElMessage({ message: t('aiSearchApplied'), type: 'success', plain: true })
  } catch (e) {
    ElMessage({ message: e?.message || t('aiSearchFailed'), type: 'error', plain: true })
  } finally {
    aiParsing.value = false
  }
}

watch(
  () => props.searchOptions,
  options => {
    if (!options.some(option => option.type === searchType.value)) {
      searchType.value = options[0]?.type || 'subject'
    }
  },
  { immediate: true }
)

watch(startDate, value => {
  if (value && endDate.value && endDate.value < value) {
    endDate.value = ''
  }
})

function openSearch() {
  if (visible.value) {
    closeSearch()
    return
  }

  loadSavedSearches()
  restoreSavedSearch()
  visible.value = true
}

function focusInput() {
  inputRef.value?.focus()
}

function focusInputOnDesktop() {
  if (!window.matchMedia('(max-width: 1024px)').matches) {
    focusInput()
  }
}

function disableEndDate(date) {
  if (!startDate.value) return false

  const start = new Date(`${startDate.value}T00:00:00`)
  return date < start
}

function closeSearch() {
  visible.value = false
  restoreSavedSearch()
}

function restoreSavedSearch() {
  const params = props.store.searchParams
  searchText.value = params.text || ''
  searchType.value = props.searchOptions.some(option => option.type === params.type)
    ? params.type
    : props.searchOptions[0]?.type || 'subject'
  startDate.value = toLocalSearchDate(params.startDate)
  endDate.value = toLocalSearchDate(params.endDate)
  unreadOnly.value = Number(params.unreadOnly) === 1
  starredOnly.value = Number(params.starredOnly) === 1
  hasAtt.value = Number(params.hasAtt) === 1
  domain.value = params.domain || ''
}

function buildParams() {
  return {
    text: searchText.value.trim(),
    type: searchType.value,
    startDate: formatSearchDate(startDate.value),
    endDate: formatSearchDate(endDate.value, true),
    unreadOnly: unreadOnly.value ? 1 : 0,
    starredOnly: starredOnly.value ? 1 : 0,
    hasAtt: hasAtt.value ? 1 : 0,
    domain: domain.value.trim().replace(/^@+/, '')
  }
}

const SAVED_KEY = 'mail-saved-searches'

function loadSavedSearches() {
  try {
    const raw = localStorage.getItem(SAVED_KEY)
    savedSearches.value = raw ? JSON.parse(raw) : []
  } catch (e) {
    savedSearches.value = []
  }
}

function persistSavedSearches() {
  localStorage.setItem(SAVED_KEY, JSON.stringify(savedSearches.value))
}

function saveCurrentSearch() {
  const params = buildParams()
  if (!params.text && !params.startDate && !params.endDate && !params.unreadOnly
      && !params.starredOnly && !params.hasAtt && !params.domain) {
    return
  }

  ElMessageBox.prompt(t('savedSearchName'), t('saveSearch'), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    inputValue: params.text || t('advancedSearch')
  }).then(({ value }) => {
    const name = String(value || '').trim()
    if (!name) return
    savedSearches.value.unshift({
      id: Date.now(),
      name: name.slice(0, 40),
      params
    })
    savedSearches.value = savedSearches.value.slice(0, 20)
    persistSavedSearches()
    ElMessage({ message: t('savedSearchSaved'), type: 'success', plain: true })
  }).catch(() => {})
}

function applySaved(item) {
  const params = item.params || {}
  searchText.value = params.text || ''
  searchType.value = params.type || 'subject'
  startDate.value = toLocalSearchDate(params.startDate)
  endDate.value = toLocalSearchDate(params.endDate)
  unreadOnly.value = Number(params.unreadOnly) === 1
  starredOnly.value = Number(params.starredOnly) === 1
  hasAtt.value = Number(params.hasAtt) === 1
  domain.value = params.domain || ''
  props.store.setSearchParams(buildParams())
  emit('search', searchText.value.trim(), searchType.value)
  closeSearch()
}

function removeSaved(item) {
  savedSearches.value = savedSearches.value.filter(row => row.id !== item.id)
  persistSavedSearches()
  ElMessage({ message: t('savedSearchDeleted'), type: 'success', plain: true })
}

function toLocalSearchDate(dateValue) {
  if (!dateValue) return ''

  const date = new Date(`${dateValue.replace(' ', 'T')}Z`)
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function formatSummaryDate(dateValue) {
  return toLocalSearchDate(dateValue)
}

function handleDocumentKeydown(event) {
  if (event.key === 'Escape' && visible.value) {
    closeSearch()
  }
}

function handleDocumentClick(event) {
  const target = event.target
  const isDatePickerPopup = target?.closest?.(
    '.el-picker__popper, .el-picker-panel'
  )

  if (
    !visible.value
    || searchRef.value?.contains(target)
    || isDatePickerPopup
  ) {
    return
  }

  event.preventDefault()
  event.stopPropagation()
  closeSearch()
}

function formatSearchDate(dateValue, endOfDay = false) {
  if (!dateValue) return ''

  const [year, month, day] = dateValue.split('-').map(Number)
  const localDate = new Date(
    year,
    month - 1,
    day,
    endOfDay ? 23 : 0,
    endOfDay ? 59 : 0,
    endOfDay ? 59 : 0,
  )

  return localDate.toISOString().slice(0, 19).replace('T', ' ')
}

function handleSearch() {
  props.store.setSearchParams(buildParams())
  emit('search', searchText.value.trim(), searchType.value)
  closeSearch()
}

function handleReset() {
  searchText.value = ''
  searchType.value = 'subject'
  startDate.value = ''
  endDate.value = ''
  unreadOnly.value = false
  starredOnly.value = false
  hasAtt.value = false
  domain.value = ''
  props.store.setSearchParams({
    text: '',
    type: 'subject',
    startDate: '',
    endDate: '',
    unreadOnly: 0,
    starredOnly: 0,
    hasAtt: 0,
    domain: ''
  })
  emit('reset')
  closeSearch()
}

onMounted(() => {
  document.addEventListener('click', handleDocumentClick, true)
  document.addEventListener('keydown', handleDocumentKeydown, true)
  void aiStore.load([])
})

onBeforeUnmount(() => {
  document.removeEventListener('click', handleDocumentClick, true)
  document.removeEventListener('keydown', handleDocumentKeydown, true)
})
</script>

<style lang="scss" scoped>
.email-search {
  position: relative;
  z-index: 20;
  width: 100%;
  max-width: 460px;
  height: 36px;
}

.search-placeholder {
  width: 100%;
  height: 36px;
  border-radius: 10px;
  border: 1px solid transparent;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 12px;
  background: var(--el-fill-color-light);
  color: var(--el-text-color-secondary);
  text-align: left;
  white-space: nowrap;
  cursor: text;
  transition: background-color 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease;

  &:hover {
    border-color: var(--light-border-color);
  }

  &.is-active {
    background: var(--el-bg-color);
    border-color: var(--el-color-primary-light-7);
  }

  .search-icon {
    flex-shrink: 0;
    opacity: 0.75;
  }
}

.search-placeholder-text {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  font-size: 13.5px;
}

.search-placeholder-text.has-search-text {
  color: var(--el-text-color-primary);
  font-weight: 500;
}

.search-clear-btn {
  width: 22px;
  height: 22px;
  border-radius: 6px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--secondary-text-color);
  cursor: pointer;
  flex-shrink: 0;
  transition: background-color 0.15s ease, color 0.15s ease;

  &:hover {
    background: var(--base-fill);
    color: var(--el-text-color-primary);
  }
}

.mobile-search-button {
  display: none;
}

@media (max-width: 767px) {
  .email-search {
    position: static;
    width: auto;
    height: auto;
  }

  .search-placeholder {
    display: none;
  }

  .mobile-search-button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 34px;
    height: 34px;
    border-radius: 9px;
    color: var(--regular-text-color);
    cursor: pointer;
    transition: background-color 0.15s ease, color 0.15s ease;

    &:hover {
      background: var(--base-fill);
      color: var(--el-text-color-primary);
    }

    &.has-filter {
      color: var(--el-color-primary);
      background: var(--el-color-primary-light-9);
    }
  }

  .email-search .search-panel-shell {
    top: calc(100% + 6px);
    left: 50%;
    right: auto;
    width: min(450px, calc(100vw - 24px));
    translate: -50% 0;
  }
}

.search-panel-shell {
  position: absolute;
  top: -4px;
  left: 0;
  z-index: 1001;
  width: 100%;
  box-sizing: border-box;
}

.search-panel {
  width: 100%;
  height: auto;
  min-height: 0;
  box-sizing: border-box;
  --el-card-bg-color: var(--el-bg-color-overlay);
  background-color: var(--el-card-bg-color) !important;
  border-radius: 14px !important;
  border: 1px solid var(--light-border-color) !important;
  box-shadow: var(--shadow-elevated) !important;
  overflow: hidden;
  isolation: isolate;
}

.search-panel :deep(.el-card__body) {
  position: relative;
  z-index: 1;
  padding: 6px;
  background-color: var(--el-card-bg-color) !important;
}

.search-panel-fade-enter-active,
.search-panel-fade-leave-active {
  transition: opacity 0.18s ease, transform 0.18s ease;
}

.search-panel-fade-enter-from,
.search-panel-fade-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}

.search-input {
  --el-input-bg-color: transparent;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 2px 10px 8px;
  border-bottom: 1px solid var(--light-border-color);

  .panel-search-icon {
    color: var(--secondary-text-color);
    flex-shrink: 0;
  }
}

.search-input :deep(.el-input__wrapper),
.search-input :deep(.el-input__wrapper.is-focus) {
  box-shadow: none !important;
  padding-left: 2px;
}

.search-input :deep(.el-input__inner::placeholder) {
  font-size: 14px;
}

.search-content {
  padding: 16px 12px 0;
}

.search-content-title {
  font-size: 12.5px;
  font-weight: 600;
  line-height: 18px;
  color: var(--regular-text-color);
  width: 100%;
  text-align: left !important;
}

.search-options {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-start;
  gap: 6px;
  margin-top: 8px;
  min-width: 0;
  max-width: 100%;
}

.search-options :deep(.el-radio-button .el-radio-button__inner) {
  border-radius: 8px !important;
  border: 1px solid var(--light-border-color) !important;
  padding: 6px 12px;
  font-size: 12.5px;
  box-shadow: none !important;
}

.search-options :deep(.el-radio-button.is-active .el-radio-button__inner) {
  border-color: var(--el-color-primary) !important;
}

.search-date-range {
  display: flex;
  gap: 10px;
  margin-top: 16px;
}

.search-date-field {
  flex: 1;
  min-width: 0;
}

.search-date-label {
  margin-bottom: 6px;
  font-size: 12.5px;
  font-weight: 600;
  line-height: 18px;
  color: var(--regular-text-color);
  text-align: left;
}

.search-date-field :deep(.el-date-editor) {
  width: 100%;
}

.search-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding: 18px 12px 10px;
}

.search-filters {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 10px;

  :deep(.el-check-tag) {
    font-size: 12.5px;
    font-weight: 400;
    border-radius: 8px;
    padding: 5px 10px;
  }

  .domain-input {
    flex: 1;
    min-width: 160px;
  }
}

.search-saved {
  margin-top: 16px;

  .saved-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 12.5px;
    font-weight: 600;
    color: var(--regular-text-color);
  }

  .saved-list {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 8px;
  }

  .saved-item {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    padding: 3px 6px 3px 10px;
    border-radius: 8px;
    background: var(--el-fill-color-light);
    color: var(--regular-text-color);
    font-size: 12.5px;
    cursor: pointer;

    &:hover {
      background: var(--base-fill);
    }
  }

  .saved-name {
    max-width: 180px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .saved-del {
    width: 18px;
    height: 18px;
    border: 0;
    border-radius: 5px;
    background: transparent;
    color: var(--secondary-text-color);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;

    &:hover {
      background: var(--el-fill-color);
      color: var(--el-color-danger);
    }
  }

  .saved-empty {
    margin-top: 8px;
    font-size: 12.5px;
    color: var(--secondary-text-color);
  }
}

.ai-search-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin: 8px 0 4px;
}

.ai-search-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 27px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--el-color-primary) 40%, transparent);
  background: color-mix(in srgb, var(--el-color-primary) 8%, transparent);
  color: var(--el-color-primary);
  font-size: 12px;
  cursor: pointer;

  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
}

.ai-search-tags {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 6px;
}

.ai-search-tag {
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--el-fill-color-light);
  color: var(--el-text-color-secondary);
  font-size: 11.5px;
}

.ai-semantic-results {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 220px;
  overflow: auto;
  margin: 4px 0 8px;
}

.ai-semantic-item {
  padding: 7px 10px;
  border-radius: 8px;
  background: var(--el-fill-color-lighter);
  cursor: pointer;

  &:hover {
    background: var(--el-fill-color-light);
  }
}

.ai-semantic-subject {
  font-size: 12.5px;
  color: var(--el-text-color-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ai-semantic-meta {
  margin-top: 2px;
  font-size: 11px;
  color: var(--el-text-color-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
