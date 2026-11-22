<template>
  <emailScroll ref="scroll"
               :cancel-success="cancelStar"
               :star-success="addStar"
               :star-add="starAdd"
               :star-cancel="starCancel"
               :getEmailList="getEmailList"
               :emailDelete="emailDelete"
               :email-read="emailRead"
               :email-archive="archiveMail"
               :thread="emailStore.threadMode"
               :show-labels="true"
               :show-unread="true"
               :highlight-text="emailStore.searchParams.text"
               actionLeft="4px"
               @jump="jumpContent"
               @refresh-success="onRefreshSuccess"
  >
    <template #actions>
      <el-tooltip :content="$t('aiDigest')" placement="bottom" :show-after="400">
        <button
          type="button"
          class="action-btn"
          :aria-label="$t('aiDigest')"
          @click="openDigest"
        >
          <Icon icon="mdi:newspaper-variant-outline" width="17" height="17" />
        </button>
      </el-tooltip>
      <el-tooltip :content="$t('conversationView')" placement="bottom" :show-after="400">
        <button
          type="button"
          class="action-btn"
          :class="{ 'is-active': emailStore.threadMode }"
          :aria-label="$t('conversationView')"
          @click="toggleThreadMode"
        >
          <Icon icon="mdi:message-text-outline" width="17" height="17" />
        </button>
      </el-tooltip>
    </template>
  </emailScroll>

  <el-dialog v-model="digestShow" :title="$t('aiDigest')" width="420px">
    <div v-if="digestLoading" class="digest-loading">{{ $t('aiCheckLoading') }}</div>
    <p v-else-if="digest?.content" class="digest-text">{{ digest.content }}</p>
    <el-empty v-else :description="$t('aiDigestEmpty')" :image-size="60" />
  </el-dialog>
</template>

<script setup>
import {useAccountStore} from "@/store/account.js";
import {useEmailStore} from "@/store/email.js";
import {useSettingStore} from "@/store/setting.js";
import emailScroll from "@/components/email-scroll/index.vue"
import {emailList, emailDelete, emailLatest, emailRead, emailArchive} from "@/request/email.js";
import {starAdd, starCancel} from "@/request/star.js";
import {Icon} from "@iconify/vue";
import {defineOptions, onBeforeUnmount, onMounted, ref, watch} from "vue";
import {sleep} from "@/utils/time-utils.js";
import router from "@/router/index.js";
import {onInboxMessage, inboxWs} from "@/websocket/client.js";
import {aiDigest} from "@/request/ai.js";

defineOptions({
  name: 'email'
})

const emailStore = useEmailStore();
const accountStore = useAccountStore();
const settingStore = useSettingStore();
const scroll = ref({})
const digestShow = ref(false)
const digestLoading = ref(false)
const digest = ref(null)
const existIds = new Set();
let pullTimer = null
let unsubscribe = null

onMounted(() => {
  emailStore.emailScroll = scroll;
  // 连接由布局层统一建立，这里只订阅推送后的列表刷新。
  unsubscribe = onInboxMessage(onWsMessage)
  emailStore.refreshUnread(0)
})

onBeforeUnmount(() => {
  if (pullTimer) {
    window.clearTimeout(pullTimer)
    pullTimer = null
  }
  unsubscribe?.()
})

watch(() => accountStore.currentAccountId, () => {
  scroll.value.refreshList();
})

watch(
  () => emailStore.searchParams,
  () => {
    scroll.value.refreshList()
  },
  {deep: true}
)

watch(() => emailStore.threadMode, () => {
  scroll.value.refreshList()
})

function toggleThreadMode() {
  emailStore.setThreadMode(!emailStore.threadMode)
}

async function openDigest() {
  digestShow.value = true
  digestLoading.value = true
  try {
    digest.value = await aiDigest()
  } catch (e) {
    digest.value = null
  } finally {
    digestLoading.value = false
  }
}

function onRefreshSuccess() {
  inboxWs.retryNow()
}

function jumpContent(email) {
  emailStore.contentData.email = emailStore.toContentEmail(email)
  emailStore.contentData.delType = 'logic'
  emailStore.contentData.showUnread = true
  emailStore.contentData.showStar = true
  emailStore.contentData.showReply = true
  emailStore.contentData.mailbox = 'inbox'
  router.push({name: 'content', params: {mailbox: 'inbox'}})
}

// 推送到达：非「全部收取」时忽略其它账号的信。
function onWsMessage(event) {
  const allReceive = accountStore.currentAccount.allReceive
  if (!allReceive && event?.accountId != null && Number(event.accountId) !== Number(accountStore.currentAccountId)) {
    return
  }
  if (emailStore.threadMode) {
    scheduleRefresh()
    return
  }
  schedulePullLatest()
}

function scheduleRefresh() {
  if (pullTimer) {
    window.clearTimeout(pullTimer)
  }
  pullTimer = window.setTimeout(() => {
    pullTimer = null
    scroll.value.refreshList?.()
  }, 300)
}

// 短时间多条推送合并成一次补拉。
function schedulePullLatest() {
  if (pullTimer) {
    window.clearTimeout(pullTimer)
  }
  pullTimer = window.setTimeout(() => {
    pullTimer = null
    void pullLatest()
  }, 150)
}

// 按当前列表最新 id 拉取之后的新邮件并插入。
async function pullLatest() {
  const searchParams = emailStore.searchParams
  if (searchParams.text || searchParams.startDate || searchParams.endDate
      || searchParams.unreadOnly || searchParams.starredOnly || searchParams.hasAtt || searchParams.domain) {
    return
  }

  if (scroll.value.firstLoad) {
    return
  }

  const latestId = scroll.value.latestEmail?.emailId
  const accountId = accountStore.currentAccountId
  const allReceive = scroll.value.latestEmail?.allReceive

  if (accountId !== scroll.value.latestEmail?.reqAccountId) {
    return
  }

  try {
    const list = await emailLatest(latestId, accountId, allReceive);

    if (accountId !== accountStore.currentAccountId || allReceive !== accountStore.currentAccount.allReceive) {
      return
    }

    if (list.length > 0) {
      emailStore.applyFullList(list)

      for (let email of list) {

        email.reqAccountId = accountId;
        email.allReceive = allReceive;

        if (!existIds.has(email.emailId)) {

          existIds.add(email.emailId)
          scroll.value.addItem(email)

          await sleep(50)
        }

      }

    }
  } catch (e) {
    if (e.code === 401 || e.code === 403) {
      settingStore.settings.autoRefresh = 1;
      inboxWs.sync();
    }
    console.error(e)
  }
}

function addStar(email) {
  emailStore.starScroll?.addItem(email)
}

function cancelStar(email) {
  emailStore.starScroll?.deleteEmail([email.emailId])
}

function getEmailList(emailId, size) {
  const accountId =  accountStore.currentAccountId;
  const allReceive = accountStore.currentAccount.allReceive;
  return emailStore.fetchList(full =>
    emailList(accountId, allReceive, emailId, 0, size, 0, full, {
      ...emailStore.searchParams,
      archived: 0,
      thread: emailStore.threadMode ? 1 : 0
    })
  ).then(data => {
    data.latestEmail.reqAccountId = accountId;
    data.latestEmail.allReceive = allReceive;
    return data;
  })
}

function readMail(payload, unread) {
  return emailRead(payload, unread)
}

function archiveMail(payload, archived) {  const data = Array.isArray(payload) ? {emailIds: payload} : {...payload}
  return emailArchive({...data, archived})
}

</script>
<style>
.icon {
  cursor: pointer;
}

.digest-loading {
  padding: 12px 0;
  color: var(--el-text-color-secondary);
  font-size: 12.5px;
}

.digest-text {
  margin: 0;
  white-space: pre-wrap;
  line-height: 1.7;
  font-size: 13.5px;
  color: var(--el-text-color-primary);
}
</style>
