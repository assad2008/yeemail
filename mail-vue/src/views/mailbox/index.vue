<template>
  <emailPaginatedList
    v-if="isArchive"
    ref="archiveListRef"
    type="archive"
    :cancel-success="cancelStar"
    :star-success="addStar"
    :star-add="starAdd"
    :star-cancel="starCancel"
    :get-email-list="getArchiveEmailList"
    :email-delete="emailDelete"
    :email-read="emailRead"
    :email-archive="archiveMail"
    :thread="emailStore.threadMode"
    :archived-mode="true"
    :show-star="true"
    :show-labels="true"
    :show-unread="true"
    :highlight-text="emailStore.searchParams.text"
    :empty-text="$t('archiveEmptyHint')"
    @jump="jumpContent"
  >
    <template #actions>
      <el-tooltip :content="$t('conversationView')" placement="bottom" :show-after="400">
        <button
          type="button"
          class="icon-btn"
          :class="{ 'is-active': emailStore.threadMode }"
          :aria-label="$t('conversationView')"
          @click="emailStore.setThreadMode(!emailStore.threadMode)"
        >
          <Icon icon="mdi:message-text-outline" width="17" height="17" />
        </button>
      </el-tooltip>
    </template>
  </emailPaginatedList>

  <emailScroll
    v-else
    ref="scroll"
    :type="mailboxType"
    :cancel-success="cancelStar"
    :star-success="addStar"
    :star-add="starAdd"
    :star-cancel="starCancel"
    :getEmailList="getLabelEmailList"
    :emailDelete="emailDelete"
    :email-read="emailRead"
    :email-archive="archiveMail"
    :thread="emailStore.threadMode"
    :archived-mode="false"
    :show-labels="true"
    :show-unread="true"
    :highlight-text="emailStore.searchParams.text"
    :empty-text="$t('labelMailboxEmpty')"
    actionLeft="4px"
    @jump="jumpContent"
  >
    <template #actions>
      <el-tooltip :content="$t('conversationView')" placement="bottom" :show-after="400">
        <button
          type="button"
          class="action-btn"
          :class="{ 'is-active': emailStore.threadMode }"
          :aria-label="$t('conversationView')"
          @click="emailStore.setThreadMode(!emailStore.threadMode)"
        >
          <Icon icon="mdi:message-text-outline" width="17" height="17" />
        </button>
      </el-tooltip>
      <span class="mailbox-title" v-if="currentLabel">{{ currentLabel.name }}</span>
    </template>
  </emailScroll>
</template>

<script setup>
import { computed, defineOptions, onActivated, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { Icon } from '@iconify/vue'
import emailScroll from '@/components/email-scroll/index.vue'
import emailPaginatedList from '@/components/email-paginated-list/index.vue'
import { useEmailStore } from '@/store/email.js'
import { useAccountStore } from '@/store/account.js'
import { useLabelStore } from '@/store/label.js'
import { emailList, emailDelete, emailRead as emailReadApi, emailArchive } from '@/request/email.js'
import { starAdd, starCancel } from '@/request/star.js'
import { onInboxMessage } from '@/websocket/client.js'
import router from '@/router/index.js'

defineOptions({
  name: 'mailbox'
})

const emailStore = useEmailStore()
const accountStore = useAccountStore()
const labelStore = useLabelStore()
const route = useRoute()
const scroll = ref(null)
const archiveListRef = ref(null)
let unsubscribe = null
let refreshTimer = null
let activated = false

// 仅在真正处于归档/标签路由时更新模式，避免跳转详情页（keep-alive 后台）时误切换分支。
const activeMode = ref(route.name === 'archive' ? 'archive' : 'label')
const activeLabelId = ref(Number(route.params.labelId) || 0)

const isArchive = computed(() => activeMode.value === 'archive')
const mailboxType = computed(() => activeMode.value)
const labelId = computed(() => activeLabelId.value)
const currentLabel = computed(() => labelStore.labels.find(item => item.labelId === labelId.value) || null)

onMounted(() => {
  labelStore.refresh()
  unsubscribe = onInboxMessage(() => scheduleRefresh())
})

onActivated(() => {
  if (!activated) {
    activated = true
    return
  }
  if (route.name === 'archive') {
    archiveListRef.value?.reloadCurrentPage?.()
  }
})

onBeforeUnmount(() => {
  if (refreshTimer) {
    window.clearTimeout(refreshTimer)
  }
  unsubscribe?.()
})

watch(
  () => [route.name, route.params.labelId],
  ([name, rawLabelId]) => {
    if (name !== 'archive' && name !== 'label') return
    const nextMode = name === 'archive' ? 'archive' : 'label'
    const nextLabelId = Number(rawLabelId) || 0
    const prevMode = activeMode.value
    const prevLabelId = activeLabelId.value

    activeMode.value = nextMode
    activeLabelId.value = nextLabelId

    if (nextMode === 'label') {
      labelStore.refresh()
      if (prevMode === 'label' && nextLabelId !== prevLabelId) {
        scroll.value?.refreshList?.()
      }
    }
  }
)

watch(() => emailStore.threadMode, () => {
  if (route.name !== 'archive' && route.name !== 'label') return
  if (isArchive.value) {
    archiveListRef.value?.refreshList?.(true)
  } else {
    scroll.value?.refreshList?.()
  }
})

watch(
  () => emailStore.searchParams,
  () => {
    if (route.name !== 'archive' && route.name !== 'label') return
    if (isArchive.value) {
      archiveListRef.value?.refreshList?.(true)
    } else {
      scroll.value?.refreshList?.()
    }
  },
  { deep: true }
)

function scheduleRefresh() {
  if (route.name !== 'archive' && route.name !== 'label') return
  if (refreshTimer) {
    window.clearTimeout(refreshTimer)
  }
  refreshTimer = window.setTimeout(() => {
    refreshTimer = null
    if (isArchive.value) {
      archiveListRef.value?.reloadCurrentPage?.()
    } else {
      scroll.value?.refreshList?.()
    }
  }, 400)
}

function jumpContent(email) {
  emailStore.contentData.email = emailStore.toContentEmail(email)
  emailStore.contentData.delType = 'logic'
  emailStore.contentData.showUnread = true
  emailStore.contentData.showStar = true
  emailStore.contentData.showReply = true
  emailStore.contentData.mailbox = isArchive.value ? 'archive' : 'label'
  router.push({
    name: 'content',
    params: { mailbox: isArchive.value ? 'archive' : 'label' },
    query: isArchive.value ? {} : { labelId: labelId.value }
  })
}

function getArchiveEmailList(page, size) {
  const accountId = accountStore.currentAccountId || 0
  const params = {
    ...emailStore.searchParams,
    archived: 1,
    thread: emailStore.threadMode ? 1 : 0,
    page,
  }
  return emailStore.fetchList(full =>
    emailList(accountId, 1, 0, 0, size, 0, full, params)
  )
}

function getLabelEmailList(emailId, size) {
  const accountId = accountStore.currentAccountId || 0
  const params = {
    ...emailStore.searchParams,
    labelId: labelId.value,
    archived: '',
    thread: emailStore.threadMode ? 1 : 0,
  }
  return emailStore.fetchList(full =>
    emailList(accountId, 1, emailId, 0, size, 0, full, params)
  )
}

function emailRead(payload, unread) {
  return emailReadApi(payload, unread)
}

function archiveMail(payload, archived) {
  const data = Array.isArray(payload) ? { emailIds: payload } : { ...payload }
  return emailArchive({ ...data, archived })
}

function addStar(email) {
  emailStore.starScroll?.addItem(email)
}

function cancelStar(email) {
  emailStore.starScroll?.deleteEmail([email.emailId])
}
</script>

<style scoped lang="scss">
.mailbox-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--el-text-color-primary);
  padding: 0 6px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
