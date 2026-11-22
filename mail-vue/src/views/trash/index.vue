<template>
  <div class="trash-page">
    <el-alert
      v-if="syncDeleteEnabled"
      class="trash-hint"
      :title="$t('trashSyncDeleteHint')"
      type="info"
      :closable="false"
      show-icon
    />

    <emailScroll
      class="trash-scroll"
      ref="scroll"
      type="trash"
      :allow-star="false"
      :show-star="false"
      :show-status="true"
      :show-account-icon="false"
      :show-first-loading="false"
      :getEmailList="getEmailList"
      :emailDelete="emailTrashDelete"
      :restore="emailTrashRestore"
      :empty-text="$t('trashEmptyHint')"
      @jump="jumpContent"
      actionLeft="4px"
    >
      <template #first>
        <el-tooltip v-if="hasPerm('email:delete')" :content="$t('emptyTrash')" placement="bottom" :show-after="400">
          <button
            type="button"
            class="trash-clear-btn"
            :disabled="emptyLoading"
            :aria-label="$t('emptyTrash')"
            @click="emptyTrash"
          >
            <Icon icon="mdi:delete-sweep-outline" width="18" height="18" />
          </button>
        </el-tooltip>
      </template>
    </emailScroll>
  </div>
</template>

<script setup>
import { computed, defineOptions, onActivated, onMounted, ref } from "vue";
import { Icon } from "@iconify/vue";
import { useI18n } from "vue-i18n";
import { ElMessage, ElMessageBox } from "element-plus";
import emailScroll from "@/components/email-scroll/index.vue";
import { useEmailStore } from "@/store/email.js";
import { useSettingStore } from "@/store/setting.js";
import { hasPerm } from "@/perm/perm.js";
import { emailTrashClear, emailTrashDelete, emailTrashList, emailTrashRestore } from "@/request/email.js";
import router from "@/router/index.js";

defineOptions({
  name: 'trash'
})

const { t } = useI18n()
const emailStore = useEmailStore();
const settingStore = useSettingStore();
const scroll = ref({});
const emptyLoading = ref(false);
let activated = false;

const syncDeleteEnabled = computed(() => settingStore.settings.syncDelete === 0);

onMounted(() => {
  emailStore.trashScroll = scroll
})

// keep-alive 页面：首次挂载由列表自己请求，之后每次进入都刷新，避免回收站数据过期。
onActivated(() => {
  if (!activated) {
    activated = true
    return
  }
  scroll.value?.refreshList?.()
})

function getEmailList(emailId, size) {
  return emailStore.fetchList(full => emailTrashList(emailId, size, full))
}

function jumpContent(email) {
  emailStore.contentData.email = emailStore.toContentEmail(email)
  emailStore.contentData.delType = 'deleted'
  emailStore.contentData.showStar = false
  emailStore.contentData.showReply = false
  emailStore.contentData.showUnread = false
  router.push({ name: 'content', params: { mailbox: 'deleted' } })
}

function emptyTrash() {
  if (emptyLoading.value) return

  ElMessageBox.confirm(t('emptyTrashConfirm'), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    type: 'warning'
  }).then(async () => {
    emptyLoading.value = true
    try {
      await emailTrashClear()
      ElMessage({
        message: t('deletePermanentlySuccessMsg'),
        type: 'success',
        plain: true
      })
      emailStore.trashScroll?.refreshList?.()
    } finally {
      emptyLoading.value = false
    }
  }).catch(() => {
  })
}
</script>

<style lang="scss" scoped>
.trash-page {
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
  background: var(--el-bg-color);
}

.trash-hint {
  flex: none;
  margin: 10px 14px 0;
  border-radius: 10px;
}

.trash-scroll {
  flex: 1;
  min-height: 0;
}

.trash-clear-btn {
  width: 30px;
  height: 30px;
  border-radius: 8px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--regular-text-color);
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease;

  &:hover:not(:disabled) {
    background: rgba(239, 68, 68, 0.1);
    color: #ef4444;
  }

  &:disabled {
    cursor: default;
    opacity: 0.5;
  }
}
</style>
