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
               :show-source-badge="isMergedInbox"
               :highlight-text="emailStore.searchParams.text"
               actionLeft="4px"
               @jump="jumpContent"
               @refresh-success="onRefreshSuccess"
  >
    <template #actions>
      <template v-if="currentSource">
        <span class="forward-chip" :style="{ '--chip-color': currentSource.color || '#409EFF' }">
          <Icon :icon="providerMeta(currentSource.provider).icon" width="13" height="13" />
          <span class="forward-address" :title="currentSource.receiveEmail">{{ currentSource.receiveEmail }}</span>
          <button type="button" class="forward-mini" @click.stop="copyReceiveAddress" :aria-label="$t('copy')">
            <Icon icon="solar:copy-outline" width="12" height="12" />
          </button>
        </span>
        <el-tooltip :content="forwardPaused ? $t('forwardResume') : $t('forwardPause')" placement="bottom" :show-after="400">
          <button
            type="button"
            class="action-btn"
            :class="{ 'is-active': forwardPaused }"
            @click.stop="toggleForwardPause"
            :aria-label="forwardPaused ? $t('forwardResume') : $t('forwardPause')"
          >
            <Icon :icon="forwardPaused ? 'mdi:play-circle-outline' : 'mdi:pause-circle-outline'" width="17" height="17" />
          </button>
        </el-tooltip>
      </template>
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
import {ElMessage} from "element-plus";
import {computed, defineOptions, onBeforeUnmount, onMounted, ref, watch} from "vue";
import {sleep} from "@/utils/time-utils.js";
import router from "@/router/index.js";
import {onInboxMessage, inboxWs} from "@/websocket/client.js";
import {aiDigest} from "@/request/ai.js";
import {useForwardSourceStore} from "@/store/forward-source.js";
import {forwardSourceUpdate} from "@/request/forward-source.js";
import {providerMeta, ForwardSourceStatusEnum} from "@/enums/forward-source-enum.js";
import {useI18n} from "vue-i18n";

const { t } = useI18n()

defineOptions({
  name: 'email'
})

const emailStore = useEmailStore();
const accountStore = useAccountStore();
const settingStore = useSettingStore();
const forwardSourceStore = useForwardSourceStore();
const scroll = ref({})
const digestShow = ref(false)
const digestLoading = ref(false)
const digest = ref(null)
const existIds = new Set();
let mailboxRevision = 0
let pullTimer = null
let unsubscribe = null

// 当前选中的是代收通道时，工具栏上展示专属接收地址与暂停开关。
const currentSource = computed(() => forwardSourceStore.sourceOf(accountStore.currentAccountId))
const forwardPaused = computed(() => currentSource.value?.status === ForwardSourceStatusEnum.PAUSED)
// 「全部收取」合并视图才需要来源徽章，单账号视图里每行都同源，加徽章反而是噪音。
const isMergedInbox = computed(() => Number(accountStore.currentAccount?.allReceive) === 1)

async function copyReceiveAddress() {
  const address = currentSource.value?.receiveEmail
  if (!address) return
  try {
    await navigator.clipboard.writeText(address)
    ElMessage({ message: t('copySuccessMsg'), type: 'success', plain: true })
  } catch (e) {
    console.error(e)
    ElMessage({ message: t('copyFailMsg'), type: 'error', plain: true })
  }
}

async function toggleForwardPause() {
  const source = currentSource.value
  if (!source) return
  const status = forwardPaused.value ? ForwardSourceStatusEnum.ACTIVE : ForwardSourceStatusEnum.PAUSED
  try {
    const updated = await forwardSourceUpdate({ sourceId: source.sourceId, status })
    forwardSourceStore.upsert(updated)
    ElMessage({
      message: status === ForwardSourceStatusEnum.PAUSED ? t('forwardPausedMsg') : t('forwardResumedMsg'),
      type: 'success',
      plain: true
    })
  } catch (e) {
    console.error(e)
  }
}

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
  mailboxRevision++
  existIds.clear()
  scroll.value.refreshList(true)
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
  // 代收确认信推送只服务于配置向导，不触发列表补拉。
  if (event?.type === 'source_verify_received') {
    return
  }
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
  const revision = mailboxRevision

  if (accountId !== scroll.value.latestEmail?.reqAccountId) {
    return
  }

  try {
    const list = await emailLatest(latestId, accountId, allReceive);

    if (revision !== mailboxRevision || allReceive !== accountStore.currentAccount.allReceive) {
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
          if (revision !== mailboxRevision) return
        }

      }

      // 插入新邮件后组件里的 total 已是最新值，与列表头部「共 N 封」同源。
      emailStore.setInboxTotal({ accountId, allReceive, total: scroll.value.total, filtered: false })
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

// 侧栏只认「整个邮箱」的封数：一旦带了搜索条件或切到会话视图，列表 total 已经不是
// 邮件封数（会话视图是会话数），这时不能把它当成邮箱总量写出去。
function isTotalFiltered() {
  const params = emailStore.searchParams
  return Boolean(
    emailStore.threadMode
    || params.text
    || params.startDate
    || params.endDate
    || params.unreadOnly
    || params.starredOnly
    || params.hasAtt
    || params.domain
    || params.labelId
  )
}

function getEmailList(emailId, size) {
  const accountId =  accountStore.currentAccountId;
  const allReceive = accountStore.currentAccount.allReceive;
  const revision = mailboxRevision
  const filtered = isTotalFiltered();
  const params = {
    ...emailStore.searchParams,
    archived: 0,
    thread: emailStore.threadMode ? 1 : 0
  }
  return emailStore.fetchList(full =>
    emailList(accountId, allReceive, emailId, 0, size, 0, full, params)
  ).then(data => {
    data.latestEmail.reqAccountId = accountId;
    data.latestEmail.allReceive = allReceive;
    // 响应回来时已经切到别的邮箱：这个 total 不属于当前选中项，直接丢掉。
    if (revision === mailboxRevision && Number(accountId) === Number(accountStore.currentAccountId)
        && Number(allReceive) === Number(accountStore.currentAccount?.allReceive)) {
      emailStore.setInboxTotal({ accountId, allReceive, total: data.total, filtered })
    }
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

/* 代收来源信息条：专属接收地址 + 一键复制 */
.forward-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 24px;
  max-width: 280px;
  min-width: 0;
  padding: 0 4px 0 7px;
  margin-right: 2px;
  border-radius: 6px;
  font-size: 11.5px;
  font-weight: 500;
  color: var(--chip-color, var(--el-color-primary));
  background: color-mix(in srgb, var(--chip-color, var(--el-color-primary)) 12%, transparent);
  border: 1px solid color-mix(in srgb, var(--chip-color, var(--el-color-primary)) 26%, transparent);
}

.forward-chip > svg,
.forward-chip .forward-mini {
  flex-shrink: 0;
}

.forward-chip .forward-address {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-variant-numeric: tabular-nums;
}

.forward-chip .forward-mini {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: inherit;
  cursor: pointer;
  opacity: 0.75;
}

.forward-chip .forward-mini:hover {
  opacity: 1;
  background: color-mix(in srgb, var(--chip-color, var(--el-color-primary)) 18%, transparent);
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
