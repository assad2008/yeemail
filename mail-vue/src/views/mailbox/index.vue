<template>
  <emailScroll
    ref="scroll"
    :type="mailboxType"
    :cancel-success="cancelStar"
    :star-success="addStar"
    :star-add="starAdd"
    :star-cancel="starCancel"
    :getEmailList="getEmailList"
    :emailDelete="emailDelete"
    :email-read="emailRead"
    :email-archive="archiveMail"
    :thread="emailStore.threadMode"
    :archived-mode="isArchive"
    :show-labels="true"
    :show-unread="true"
    :highlight-text="emailStore.searchParams.text"
    :empty-text="isArchive ? $t('archiveEmptyHint') : $t('labelMailboxEmpty')"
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
      <span class="mailbox-title" v-if="!isArchive && currentLabel">{{ currentLabel.name }}</span>
    </template>
  </emailScroll>
</template>

<script setup>
import { computed, defineOptions, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { Icon } from '@iconify/vue'
import emailScroll from '@/components/email-scroll/index.vue'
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
const scroll = ref({})
let unsubscribe = null
let refreshTimer = null

const isArchive = computed(() => route.name === 'archive')
const mailboxType = computed(() => (isArchive.value ? 'archive' : 'label'))
const labelId = computed(() => Number(route.params.labelId) || 0)
const currentLabel = computed(() => labelStore.labels.find(item => item.labelId === labelId.value) || null)

onMounted(() => {
  labelStore.refresh()
  unsubscribe = onInboxMessage(() => scheduleRefresh())
})

onBeforeUnmount(() => {
  if (refreshTimer) {
    window.clearTimeout(refreshTimer)
  }
  unsubscribe?.()
})

watch(() => [route.name, labelId.value], () => {
  if (!isArchive.value) {
    labelStore.refresh()
  }
  scroll.value?.refreshList?.()
})

function scheduleRefresh() {
  if (refreshTimer) {
    window.clearTimeout(refreshTimer)
  }
  refreshTimer = window.setTimeout(() => {
    refreshTimer = null
    scroll.value?.refreshList?.()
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

function getEmailList(emailId, size) {
  const accountId = accountStore.currentAccountId || 0
  const params = {
    ...emailStore.searchParams,
    thread: emailStore.threadMode ? 1 : 0
  }

  if (isArchive.value) {
    params.archived = 1
  } else {
    params.labelId = labelId.value
    params.archived = ''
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
