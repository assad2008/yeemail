<template>
  <div class="email-list-box">
    <emailPaginatedList
      ref="sysEmailList"
      type="all-email"
      :get-email-list="getEmailList"
      :email-delete="allEmailDelete"
      :show-star="false"
      show-user-info
      show-status
      :highlight-text="allEmailStore.searchParams.text"
      @jump="jumpContent"
      @refresh-success="onRefreshSuccess"
      @right-search="rightSearch"
    >
      <template #first>
        <el-tooltip v-if="hasPerm('all-email:delete')" :content="$t('clearEmail')" placement="bottom" :show-after="400">
          <button
            type="button"
            class="icon-btn"
            :aria-label="$t('clearEmail')"
            @click="openBathDelete"
          >
            <Icon icon="fluent:broom-sparkle-16-regular" width="18" height="18" />
          </button>
        </el-tooltip>
      </template>
    </emailPaginatedList>

    <el-dialog v-model="showBathDelete" :title="$t('clearEmail')" width="335" @closed="closedClear">
      <div class="clear-email">
        <el-input v-model="clearParams.sendName" :placeholder="$t('sender')" @keyup.enter="batchDelete" />
        <el-input v-model="clearParams.subject" :placeholder="$t('subject')" @keyup.enter="batchDelete" />
        <el-input v-model="clearParams.sendEmail" :placeholder="$t('sendEmailAddress')" @keyup.enter="batchDelete" />
        <el-input v-model="clearParams.toEmail" :placeholder="$t('toEmail')" @keyup.enter="batchDelete" />
        <el-date-picker
          popper-class="my-date-picker"
          v-model="clearTime"
          type="daterange"
          :teleported="false"
          unlink-panels
          :range-separator="t('to')"
          size="default"
        />
        <div class="clear-button">
          <el-select v-model="clearParams.type" style="width: 200px">
            <el-option key="eq" :label="t('equal')" value="eq" />
            <el-option key="left" :label="t('leading')" value="left" />
            <el-option key="include" :label="t('include')" value="include" />
          </el-select>
          <el-button :loading="clearLoading" type="primary" @click="batchDelete">{{ t('clear') }}</el-button>
        </div>
      </div>
    </el-dialog>
  </div>
</template>

<script setup>
import { defineOptions, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";
import { Icon } from "@iconify/vue";
import { ElMessage, ElMessageBox } from "element-plus";
import { useI18n } from "vue-i18n";
import emailPaginatedList from "@/components/email-paginated-list/index.vue";
import router from "@/router/index.js";
import { useAllEmailStore } from "@/store/all-email.js";
import { useEmailStore } from "@/store/email.js";
import { useSettingStore } from "@/store/setting.js";
import { hasPerm } from "@/perm/perm.js";
import {
  allEmailList,
  allEmailDelete,
  allEmailBatchDelete,
  allEmailLatest
} from "@/request/all-email.js";
import { toUtc } from "@/utils/day.js";
import { allEmailWs, isAutoRefreshEnabled } from "@/websocket/client.js";

defineOptions({
  name: 'all-email'
})

const { t } = useI18n();
const emailStore = useEmailStore();
const allEmailStore = useAllEmailStore();
const settingStore = useSettingStore();

const sysEmailList = ref(null);
const clearTime = ref('');
const showBathDelete = ref(false);
const clearLoading = ref(false);
let pullTimer = null;

const params = reactive({
  timeSort: 0,
});

const clearParams = reactive({
  subject: '',
  sendEmail: '',
  sendName: '',
  startTime: '',
  toEmail: '',
  endTime: '',
  type: 'eq',
});

onMounted(() => {
  // 全部邮件实时：连共享 hub，含无人收件；重连后补拉
  allEmailWs.start({
    isEnabled: () => isAutoRefreshEnabled(settingStore.settings.autoRefresh),
    onMessage: () => schedulePullLatest(),
    onReconnect: () => schedulePullLatest(),
  });
});

onBeforeUnmount(() => {
  if (pullTimer) {
    window.clearTimeout(pullTimer);
    pullTimer = null;
  }
  allEmailWs.stop();
});

watch(() => settingStore.settings.autoRefresh, () => {
  allEmailWs.sync();
});

watch(
  () => allEmailStore.searchParams,
  () => {
    sysEmailList.value?.refreshList?.(true);
  },
  { deep: true }
);

function onRefreshSuccess() {
  allEmailWs.retryNow();
}

function resetClearParams() {
  clearParams.subject = '';
  clearParams.sendEmail = '';
  clearParams.sendName = '';
  clearParams.startTime = '';
  clearParams.toEmail = '';
  clearParams.endTime = '';
}

function closedClear() {
  resetClearParams();
  clearParams.type = 'eq';
  clearTime.value = null;
}

function openBathDelete() {
  showBathDelete.value = true;
}

function batchDelete() {
  if (clearLoading.value) return;

  if (clearTime.value) {
    clearParams.startTime = toUtc(clearTime.value[0]).format("YYYY-MM-DD HH:mm:ss");
    clearParams.endTime = toUtc(clearTime.value[1]).add(1, 'day').format("YYYY-MM-DD HH:mm:ss");
  }

  if (!clearParams.sendEmail && !clearParams.sendName && !clearParams.subject && !clearParams.toEmail && !clearTime.value) {
    showBathDelete.value = false;
    return;
  }

  ElMessageBox.confirm(t('delAllConfirm'), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    type: 'warning',
  }).then(() => {
    clearLoading.value = true;
    allEmailBatchDelete(clearParams).then(() => {
      ElMessage({
        message: t('clearSuccess'),
        type: "success",
        plain: true
      });
      showBathDelete.value = false;
      resetClearParams();
      sysEmailList.value?.refreshList?.(true);
    }).finally(() => {
      clearLoading.value = false;
    });
  }).catch(() => {});
}

function rightSearch(type, value) {
  const typeMap = { name: 'sender', user: 'user', account: 'account' };
  allEmailStore.setSearchParams({
    text: value || '',
    type: typeMap[type] || 'subject',
    startDate: '',
    endDate: '',
  });
}

function jumpContent(email) {
  emailStore.contentData.email = emailStore.toContentEmail(email);
  emailStore.contentData.delType = 'physics';
  // 管理员查看全部邮件时不改动邮件归属用户的未读状态。
  emailStore.contentData.showUnread = false;
  emailStore.contentData.showStar = false;
  emailStore.contentData.showReply = false;
  router.push({ name: 'content', params: { mailbox: 'all-mail' } });
}

function getEmailList(page, size) {
  const search = allEmailStore.searchParams;
  return emailStore.fetchList(full => allEmailList({
    page,
    size,
    full,
    timeSort: params.timeSort,
    type: search.status || 'all',
    text: search.text,
    searchType: search.type,
    startDate: search.startDate,
    endDate: search.endDate,
  }));
}

// 短时间多条推送合并成一次补拉。
function schedulePullLatest() {
  if (pullTimer) {
    window.clearTimeout(pullTimer);
  }
  pullTimer = window.setTimeout(() => {
    pullTimer = null;
    void pullLatest();
  }, 150);
}

// 按当前列表最新 id 拉取之后的新邮件并更新当前页/总数。
async function pullLatest() {
  const latestId = sysEmailList.value?.latestEmail?.emailId;
  if (!latestId && latestId !== 0) return;
  if (sysEmailList.value?.firstLoad) return;

  const search = allEmailStore.searchParams;
  if (search.text || search.startDate || search.endDate || (search.status && search.status !== 'all' && search.status !== 'receive')) {
    return;
  }

  try {
    const curTimeSort = params.timeSort;
    const curStatus = search.status;
    const list = await allEmailLatest(latestId);

    if (!list.length) return;
    if (params.timeSort !== curTimeSort || allEmailStore.searchParams.status !== curStatus) return;

    emailStore.applyFullList(list);
    for (const email of list) {
      sysEmailList.value?.addItem?.(email);
    }
  } catch (e) {
    if (e.code === 401 || e.code === 403) {
      settingStore.settings.autoRefresh = 1;
      allEmailWs.sync();
    }
    console.error(e);
  }
}
</script>

<style>
@media (max-width: 767px) {
  .el-date-range-picker .el-picker-panel__body {
    min-width: auto;
  }

  .my-date-picker::after {
    content: "";
    position: absolute;
    left: 0;
    right: 0;
    height: 20px;
    background: transparent;
  }

  .el-date-range-picker__content {
    width: 100%;
  }

  .el-date-range-picker {
    width: 300px;
  }

  .el-tooltip .el-picker_popper {
    padding-bottom: 200px;
  }

  .el-date-range-picker__content.is-left {
    border-right: 0;
  }
}
</style>

<style scoped lang="scss">
.email-list-box {
  height: 100%;
  width: 100%;
  overflow: hidden;
}

.clear-email {
  display: flex;
  flex-direction: column;
  gap: 15px;
}

.clear-button {
  display: flex;
  align-items: center;
  gap: 15px;

  .el-button {
    width: 100%;
  }
}

:deep(.el-date-editor.el-input__wrapper) {
  width: 303px;
}
</style>
