<template>
  <div class="paginated-mail-page">
    <!-- 顶部操作栏 -->
    <div class="toolbar">
      <div class="check-col">
        <el-checkbox
          v-model="checkAll"
          :indeterminate="isIndeterminate"
          :disabled="!emailList.length || loading"
          @change="handleCheckAllChange"
        />
      </div>

      <div class="toolbar-actions">
        <el-tooltip :content="$t('refresh')" placement="bottom" :show-after="400">
          <button
            type="button"
            class="icon-btn"
            :class="{ 'is-spinning': loading }"
            :aria-label="$t('refresh')"
            @click="handleRefresh"
          >
            <Icon icon="ion:reload" width="16" height="16" />
          </button>
        </el-tooltip>

        <slot name="actions"></slot>
        <slot name="first"></slot>

        <template v-if="selectedCount > 0">
          <span class="toolbar-divider"></span>
          <span class="selected-pill">{{ $t('selectedCount', { count: selectedCount }) }}</span>

          <el-tooltip v-if="isTrash && canDelete" :content="$t('restoreSelected')" placement="bottom" :show-after="400">
            <button
              type="button"
              class="icon-btn"
              :aria-label="$t('restoreSelected')"
              @click="handleRestoreSelected"
            >
              <Icon icon="mdi:restore" width="18" height="18" />
            </button>
          </el-tooltip>

          <el-tooltip v-if="canArchive && !archivedMode" :content="$t('archive')" placement="bottom" :show-after="400">
            <button
              type="button"
              class="icon-btn"
              :aria-label="$t('archive')"
              @click="handleArchiveSelected(1)"
            >
              <Icon icon="mdi:archive-arrow-down-outline" width="18" height="18" />
            </button>
          </el-tooltip>

          <el-tooltip v-if="canArchive && archivedMode" :content="$t('unarchive')" placement="bottom" :show-after="400">
            <button
              type="button"
              class="icon-btn"
              :aria-label="$t('unarchive')"
              @click="handleArchiveSelected(0)"
            >
              <Icon icon="mdi:archive-arrow-up-outline" width="18" height="18" />
            </button>
          </el-tooltip>

          <el-tooltip v-if="canLabel" :content="$t('labels')" placement="bottom" :show-after="400">
            <button
              type="button"
              class="icon-btn"
              :aria-label="$t('labels')"
              @click="openLabelDialog('label')"
            >
              <Icon icon="mdi:label-multiple-outline" width="18" height="18" />
            </button>
          </el-tooltip>

          <el-tooltip v-if="canLabel" :content="$t('folders')" placement="bottom" :show-after="400">
            <button
              type="button"
              class="icon-btn"
              :aria-label="$t('folders')"
              @click="openLabelDialog('folder')"
            >
              <Icon icon="mdi:folder-move-outline" width="18" height="18" />
            </button>
          </el-tooltip>

          <el-tooltip v-if="canQuickRead" :content="$t('markAsRead')" placement="bottom" :show-after="400">
            <button
              type="button"
              class="icon-btn"
              :aria-label="$t('markAsRead')"
              @click="handleReadSelected(1)"
            >
              <Icon icon="fluent:mail-read-20-regular" width="18" height="18" />
            </button>
          </el-tooltip>

          <el-tooltip v-if="canQuickRead" :content="$t('markAsUnread')" placement="bottom" :show-after="400">
            <button
              type="button"
              class="icon-btn"
              :aria-label="$t('markAsUnread')"
              @click="handleReadSelected(0)"
            >
              <Icon icon="fluent:mail-unread-20-regular" width="18" height="18" />
            </button>
          </el-tooltip>

          <el-tooltip v-if="canDelete" :content="isTrash ? $t('deletePermanently') : $t('delete')" placement="bottom" :show-after="400">
            <button
              type="button"
              class="icon-btn is-danger"
              :aria-label="isTrash ? $t('deletePermanently') : $t('delete')"
              @click="handleDeleteSelected"
            >
              <Icon :icon="isTrash ? 'mdi:delete-forever-outline' : 'uiw:delete'" width="15" height="15" />
            </button>
          </el-tooltip>
        </template>
      </div>

      <div class="toolbar-right">
        <span class="total-badge" v-if="total > 0">{{ $t('emailCount', { total }) }}</span>
      </div>
    </div>

    <!-- 邮件列表主体 -->
    <div ref="listBodyRef" class="list-body" @scroll="onListScroll">
      <!-- 骨架屏 -->
      <div v-if="loading" class="email-list is-skeleton">
        <div
          v-for="n in skeletonRows"
          :key="n"
          class="email-row skeleton-row"
          :class="{ 'has-meta': showUserInfo }"
        >
          <div class="row-check">
            <el-checkbox disabled />
          </div>
          <div v-if="showStar" class="row-star is-skeleton-star">
            <Icon icon="mdi:star-outline" width="17" height="17" />
          </div>
          <div class="row-main">
            <div class="col-sender">
              <span v-if="showStatus" class="skeleton-dot"></span>
              <el-skeleton animated class="skeleton-sender">
                <template #template>
                  <el-skeleton-item variant="text" style="width: 112px; height: 13px;" />
                </template>
              </el-skeleton>
            </div>
            <div class="col-content">
              <el-skeleton animated>
                <template #template>
                  <el-skeleton-item variant="text" class="skeleton-subject" />
                  <div v-if="showUserInfo" class="skeleton-meta-row">
                    <el-skeleton-item variant="text" style="width: 140px; height: 11px;" />
                    <el-skeleton-item variant="text" style="width: 155px; height: 11px;" />
                  </div>
                </template>
              </el-skeleton>
            </div>
            <div class="col-right">
              <el-skeleton animated>
                <template #template>
                  <el-skeleton-item variant="text" style="width: 48px; height: 12px;" />
                </template>
              </el-skeleton>
            </div>
          </div>
        </div>
      </div>

      <!-- 列表内容 -->
      <div v-else-if="emailList.length > 0" class="email-list">
        <div
          v-for="item in emailList"
          :key="item.emailId"
          class="email-row"
          :class="{
            'has-meta': showUserInfo,
            'is-unread': showUnread && item.unread === EmailUnreadEnum.UNREAD,
            'is-checked': item.checked,
            'is-context-active': item.rightChecked,
          }"
          @click="jumpDetails(item)"
          @contextmenu="handleContextmenu($event, item)"
        >
          <div class="row-check" @click.stop>
            <el-checkbox
              v-model="item.checked"
              :disabled="!item.checked && isSelectMax"
            />
          </div>

          <button
            v-if="showStar"
            type="button"
            class="row-star"
            :class="{ 'is-starred': item.isStar }"
            :aria-label="$t('star')"
            @click.stop="starChange(item)"
          >
            <Icon v-if="item.isStar" class="star-filled" icon="mdi:star" width="17" height="17" />
            <Icon v-else icon="mdi:star-outline" width="17" height="17" />
          </button>

          <div class="row-main">
            <div class="col-sender">
              <el-tooltip
                v-if="showStatus && item.statusMeta"
                effect="dark"
                :content="item.statusMeta.content"
                :show-after="300"
              >
                <span class="status-badge" :class="`tone-${item.statusMeta.tone}`">
                  <Icon :icon="item.statusMeta.icon" width="13" height="13" />
                </span>
              </el-tooltip>

              <span
                v-if="showUnread && item.unread === EmailUnreadEnum.UNREAD"
                class="unread-dot"
              ></span>

              <span class="sender-name" v-html="item.nameHtml"></span>

              <span
                v-if="item.threadCount > 1"
                class="thread-count"
                :title="$t('threadMessages', { count: item.threadCount })"
              >
                {{ item.threadCount }}
              </span>

              <span v-if="showStar && item.isStar" class="mobile-star-badge">
                <Icon class="star-filled" icon="mdi:star" width="15" height="15" />
              </span>

              <span class="mobile-time">{{ item.formatCreateTime }}</span>
            </div>

            <div class="col-content">
              <div class="content-primary">
                <div
                  v-if="hasInlineTags(item)"
                  class="inline-tags"
                >
                  <span v-if="showLabels && item.folder" class="folder-chip">
                    <Icon icon="mdi:folder-outline" width="11" height="11" />
                    <span class="chip-text">{{ item.folder.name }}</span>
                  </span>
                  <span
                    v-for="label in (showLabels ? (item.labels || []).slice(0, 3) : [])"
                    :key="label.labelId"
                    class="label-chip"
                    :style="{ '--chip-color': label.color || 'var(--el-color-primary)' }"
                  >
                    <span class="chip-text">{{ label.name }}</span>
                  </span>
                  <span v-if="showLabels && (item.labels || []).length > 3" class="label-more">
                    +{{ item.labels.length - 3 }}
                  </span>
                  <span
                    v-if="item.code"
                    class="code-tag"
                    :title="$t('copyCode')"
                    @click.stop="copyCode(item.code)"
                  >
                    {{ t('codeLabel') }}{{ item.code }}
                  </span>
                  <span v-if="aiOf(item)?.phishingRisk === 'danger'" class="ai-risk-tag">
                    {{ $t('aiRiskShort') }}
                  </span>
                  <span v-else-if="aiOf(item)?.phishingRisk === 'caution'" class="ai-risk-tag caution">
                    {{ $t('aiCautionShort') }}
                  </span>
                </div>

                <div class="subject-line">
                  <span
                    v-if="item.hasSubject"
                    class="subject-text"
                    v-html="item.subjectHtml"
                  ></span>
                  <span v-else class="subject-text is-empty">({{ $t('noSubject') }})</span>

                  <span v-if="aiOf(item)?.summary" class="snippet-wrap">
                    <span class="snippet-sep">—</span>
                    <Icon class="ai-sparkle-icon" icon="mdi:creation" width="12" height="12" />
                    <span class="snippet-text">{{ aiOf(item).summary }}</span>
                  </span>
                  <span v-else-if="hasSnippet(item)" class="snippet-wrap">
                    <span class="snippet-sep">—</span>
                    <span class="snippet-text" v-html="item.listHtml"></span>
                  </span>
                </div>
              </div>

              <div v-if="showUserInfo" class="content-meta">
                <el-tooltip
                  v-if="item.forwardOrigin"
                  placement="top"
                  :show-after="300"
                  :content="item.forwardOrigin.title"
                >
                  <span
                    class="forward-origin"
                    :style="{ '--origin-color': item.forwardOrigin.color }"
                    @click.stop="copyCode(item.forwardOrigin.address)"
                  >
                    <Icon :icon="item.forwardOrigin.icon" width="13" height="13" />
                    <span class="forward-origin-label">{{ t('forwardedFromLabel') }}</span>
                    <span class="forward-origin-address" v-html="item.forwardOriginHtml"></span>
                    <Icon class="forward-origin-copy" icon="solar:copy-outline" width="11" height="11" />
                  </span>
                </el-tooltip>
                <span v-if="item.userEmail" class="meta-item" :title="item.userEmail">
                  <Icon icon="mynaui:user" width="13" height="13" />
                  <span v-html="item.userEmailHtml"></span>
                </span>
                <span v-if="item.accountEmail" class="meta-item" :title="item.accountEmail">
                  <Icon icon="mdi:email-outline" width="13" height="13" />
                  <span v-html="item.accountEmailHtml"></span>
                </span>
                <span v-if="item.isDel && item.status !== 6 && !isTrash" class="deleted-tag">
                  <Icon icon="mdi:delete-outline" width="12" height="12" />
                  <span>{{ t('selectDeleted') }}</span>
                </span>
              </div>
            </div>

            <div class="col-right">
              <span
                v-if="item.threadCount > 1 && item.threadUnread > 0"
                class="thread-unread"
              >{{ item.threadUnread }}</span>
              <span class="row-time">{{ item.formatCreateTime }}</span>

              <div v-if="selectedCount === 0 && hasRowQuickActions" class="row-actions" @click.stop>
                <el-tooltip
                  v-if="isTrash && canDelete"
                  :content="$t('restore')"
                  placement="top"
                  :show-after="350"
                >
                  <button
                    type="button"
                    class="quick-btn"
                    :aria-label="$t('restore')"
                    @click="restoreEmails([item.emailId])"
                  >
                    <Icon icon="mdi:restore" width="16" height="16" />
                  </button>
                </el-tooltip>

                <el-tooltip
                  v-if="canArchive"
                  :content="archivedMode ? $t('unarchive') : $t('archive')"
                  placement="top"
                  :show-after="350"
                >
                  <button
                    type="button"
                    class="quick-btn"
                    :aria-label="archivedMode ? $t('unarchive') : $t('archive')"
                    @click="archiveRows([item], archivedMode ? 0 : 1)"
                  >
                    <Icon :icon="archivedMode ? 'mdi:archive-arrow-up-outline' : 'mdi:archive-arrow-down-outline'" width="16" height="16" />
                  </button>
                </el-tooltip>

                <el-tooltip
                  v-if="canQuickRead && item.unread === EmailUnreadEnum.UNREAD"
                  :content="$t('markAsRead')"
                  placement="top"
                  :show-after="350"
                >
                  <button
                    type="button"
                    class="quick-btn"
                    :aria-label="$t('markAsRead')"
                    @click="markRowsRead([item], 1)"
                  >
                    <Icon icon="mdi:email-open-outline" width="16" height="16" />
                  </button>
                </el-tooltip>
                <el-tooltip
                  v-else-if="canQuickRead"
                  :content="$t('markAsUnread')"
                  placement="top"
                  :show-after="350"
                >
                  <button
                    type="button"
                    class="quick-btn"
                    :aria-label="$t('markAsUnread')"
                    @click="markRowsRead([item], 0)"
                  >
                    <Icon icon="mdi:email-mark-as-unread" width="16" height="16" />
                  </button>
                </el-tooltip>

                <el-tooltip
                  v-if="canDelete"
                  :content="isTrash ? $t('deletePermanently') : $t('delete')"
                  placement="top"
                  :show-after="350"
                >
                  <button
                    type="button"
                    class="quick-btn is-danger"
                    :aria-label="isTrash ? $t('deletePermanently') : $t('delete')"
                    @click="deleteOne(item)"
                  >
                    <Icon :icon="isTrash ? 'mdi:delete-forever-outline' : 'mdi:trash-can-outline'" width="16" height="16" />
                  </button>
                </el-tooltip>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 空状态 -->
      <div v-else class="empty-state">
        <el-empty :image-size="isMobile ? 100 : 116" :description="emptyText || $t('noMessagesFound')" />
      </div>
    </div>

    <!-- 底部分页栏 -->
    <div v-if="total > 0" class="pagination-bar">
      <div class="pagination-info">
        {{ t('pageRangeInfo', { start: pageRangeStart, end: pageRangeEnd, total }) }}
      </div>

      <el-pagination
        class="desktop-pagination"
        :current-page="pagination.page"
        :page-size="pagination.size"
        :page-sizes="[15, 30, 50]"
        :total="total"
        :pager-count="7"
        background
        size="small"
        layout="sizes, prev, pager, next"
        @current-change="handlePageChange"
        @size-change="handleSizeChange"
      />

      <el-pagination
        class="mobile-pagination"
        :current-page="pagination.page"
        :page-size="pagination.size"
        :total="total"
        :pager-count="5"
        background
        size="small"
        layout="prev, pager, next"
        @current-change="handlePageChange"
      />
    </div>

    <!-- 右键菜单 -->
    <el-dropdown
      ref="dropdownRef"
      :virtual-ref="triggerRef"
      :show-arrow="false"
      :popper-options="{
        modifiers: [{ name: 'offset', options: { offset: [0, 0] } }],
      }"
      virtual-triggering
      trigger="contextmenu"
      placement="bottom-start"
      @visible-change="onDropdownVisibleChange"
    >
      <template #dropdown>
        <el-dropdown-menu>
          <el-dropdown-item v-if="rightClickEmail.code" @click="copyCode(rightClickEmail.code)">
            <div class="right-dropdown-item">
              <Icon icon="fluent-color:clipboard-24" width="17" height="17" />
              <span>{{ t('copyCode') }}</span>
            </div>
          </el-dropdown-item>

          <el-dropdown-item
            v-if="canQuickRead && rightClickEmail.unread === EmailUnreadEnum.UNREAD"
            @click="markRowsRead([rightClickEmail], 1)"
          >
            <div class="right-dropdown-item">
              <Icon icon="fluent:mail-read-20-regular" width="17" height="17" />
              <span>{{ t('markAsRead') }}</span>
            </div>
          </el-dropdown-item>

          <el-dropdown-item
            v-if="canQuickRead && rightClickEmail.unread === EmailUnreadEnum.READ"
            @click="markRowsRead([rightClickEmail], 0)"
          >
            <div class="right-dropdown-item">
              <Icon icon="fluent:mail-unread-20-regular" width="17" height="17" />
              <span>{{ t('markAsUnread') }}</span>
            </div>
          </el-dropdown-item>

          <el-dropdown-item v-if="canArchive" @click="archiveRows([rightClickEmail], archivedMode ? 0 : 1)">
            <div class="right-dropdown-item">
              <Icon :icon="archivedMode ? 'mdi:archive-arrow-up-outline' : 'mdi:archive-arrow-down-outline'" width="17" height="17" />
              <span>{{ archivedMode ? t('unarchive') : t('archive') }}</span>
            </div>
          </el-dropdown-item>

          <el-dropdown-item v-if="canLabel" @click="openLabelDialog('label', [rightClickEmail])">
            <div class="right-dropdown-item">
              <Icon icon="mdi:label-multiple-outline" width="17" height="17" />
              <span>{{ t('labels') }}</span>
            </div>
          </el-dropdown-item>

          <el-dropdown-item v-if="canLabel" @click="openLabelDialog('folder', [rightClickEmail])">
            <div class="right-dropdown-item">
              <Icon icon="mdi:folder-move-outline" width="17" height="17" />
              <span>{{ t('moveToFolder') }}</span>
            </div>
          </el-dropdown-item>

          <el-dropdown-item v-if="isTrash && canDelete" @click="restoreEmails([rightClickEmail.emailId])">
            <div class="right-dropdown-item">
              <Icon icon="mdi:restore" width="17" height="17" />
              <span>{{ t('restore') }}</span>
            </div>
          </el-dropdown-item>

          <el-dropdown-item v-if="canReplyForward" @click="openReply(rightClickEmail)">
            <div class="right-dropdown-item">
              <Icon icon="fluent-mdl2:reply" width="15" height="15" />
              <span>{{ t('reply') }}</span>
            </div>
          </el-dropdown-item>

          <el-dropdown-item v-if="canReplyForward" @click="openForward(rightClickEmail)">
            <div class="right-dropdown-item">
              <Icon icon="iconoir:arrow-up-right" width="16" height="16" />
              <span>{{ t('forward') }}</span>
            </div>
          </el-dropdown-item>

          <el-dropdown-item v-if="showStar && (rightClickEmail.isStar || allowStar)" @click="starChange(rightClickEmail)">
            <div class="right-dropdown-item">
              <Icon icon="solar:star-line-duotone" width="17" height="17" />
              <span>{{ t('star') }}</span>
            </div>
          </el-dropdown-item>

          <el-dropdown-item v-if="type === 'all-email' && rightClickEmail.userEmail" @click="emit('right-search', 'user', rightClickEmail.userEmail)">
            <div class="right-dropdown-item">
              <Icon icon="iconoir:search" width="16" height="16" />
              <span>{{ t('searchUser') }}</span>
            </div>
          </el-dropdown-item>

          <el-dropdown-item v-if="type === 'all-email' && rightClickEmail.accountEmail" @click="emit('right-search', 'account', rightClickEmail.accountEmail)">
            <div class="right-dropdown-item">
              <Icon icon="iconoir:search" width="16" height="16" />
              <span>{{ t('searchEmail') }}</span>
            </div>
          </el-dropdown-item>

          <el-dropdown-item v-if="type === 'all-email' && rightClickEmail.name" @click="emit('right-search', 'name', rightClickEmail.name)">
            <div class="right-dropdown-item">
              <Icon icon="iconoir:search" width="16" height="16" />
              <span>{{ t('searchSender') }}</span>
            </div>
          </el-dropdown-item>

          <el-dropdown-item v-if="canDelete" @click="deleteOne(rightClickEmail)">
            <div class="right-dropdown-item danger-item">
              <Icon :icon="isTrash ? 'mdi:delete-forever-outline' : 'uiw:delete'" width="15" height="15" />
              <span>{{ isTrash ? t('deletePermanently') : t('delete') }}</span>
            </div>
          </el-dropdown-item>
        </el-dropdown-menu>
      </template>
    </el-dropdown>

    <mailLabelDialog
      v-if="canLabel"
      v-model="labelDialogShow"
      :mode="labelDialogMode"
      :target="labelTarget"
      @done="onLabelDone"
    />
  </div>
</template>

<script setup>
import { computed, onActivated, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";
import { Icon } from "@iconify/vue";
import { ElMessage, ElMessageBox } from "element-plus";
import { useI18n } from "vue-i18n";
import mailLabelDialog from "@/components/mail-label-dialog/index.vue";
import { useEmailStore } from "@/store/email.js";
import { useUiStore } from "@/store/ui.js";
import { useSettingStore } from "@/store/setting.js";
import { useLabelStore } from "@/store/label.js";
import { useAiStore } from "@/store/ai.js";
import { hasPerm } from "@/perm/perm.js";
import { EmailUnreadEnum } from "@/enums/email-enum.js";
import { providerMeta } from "@/enums/forward-source-enum.js";
import { fromNow } from "@/utils/day.js";
import { sleep } from "@/utils/time-utils.js";

const MAX_SELECT_COUNT = 95;

const props = defineProps({
  getEmailList: {
    type: Function,
    required: true
  },
  emailDelete: Function,
  emailRead: Function,
  emailArchive: Function,
  starAdd: Function,
  starCancel: Function,
  starSuccess: Function,
  cancelSuccess: Function,
  restore: Function,
  type: {
    type: String,
    default: 'all-email'
  },
  thread: {
    type: Boolean,
    default: false
  },
  archivedMode: {
    type: Boolean,
    default: false
  },
  showLabels: {
    type: Boolean,
    default: false
  },
  showStatus: {
    type: Boolean,
    default: false
  },
  showUserInfo: {
    type: Boolean,
    default: false
  },
  showStar: {
    type: Boolean,
    default: false
  },
  allowStar: {
    type: Boolean,
    default: true
  },
  showUnread: {
    type: Boolean,
    default: false
  },
  highlightText: {
    type: String,
    default: ''
  },
  emptyText: {
    type: String,
    default: ''
  },
  defaultPageSize: {
    type: Number,
    default: 15
  }
});

const emit = defineEmits(['jump', 'refresh-success', 'right-search']);

const { t } = useI18n();
const emailStore = useEmailStore();
const uiStore = useUiStore();
const settingStore = useSettingStore();
const labelStore = useLabelStore();
const aiStore = useAiStore();

const listBodyRef = ref(null);
const dropdownRef = ref(null);
const emailList = reactive([]);
const total = ref(0);
const loading = ref(false);
const firstLoad = ref(true);
const latestEmail = ref(null);
const checkAll = ref(false);
const isIndeterminate = ref(false);
const rightClickEmail = ref({});
const dropdownShow = ref(false);
const dropdownCloseLock = ref(false);
const isMobile = ref(window.innerWidth <= 1024);

const labelDialogShow = ref(false);
const labelDialogMode = ref('label');
const labelTarget = ref([]);
let labelDialogRows = [];

let savedScrollTop = 0;
let requestSeq = 0;
let timeRefreshTimer = null;
let ignoreNextDeleteWatch = false;

const pagination = reactive({
  page: 1,
  size: props.defaultPageSize || 15,
});

const position = ref(DOMRect.fromRect({ x: 0, y: 0 }));
const triggerRef = ref({
  getBoundingClientRect() {
    return position.value;
  }
});

const isTrash = computed(() => props.type === 'trash');
const canDelete = computed(() => {
  if (typeof props.emailDelete !== 'function') return false;
  return props.type === 'all-email' ? hasPerm('all-email:delete') : hasPerm('email:delete');
});
const canArchive = computed(() =>
  typeof props.emailArchive === 'function' && ['star', 'archive', 'label'].includes(props.type)
);
const canLabel = computed(() => ['star', 'archive', 'label'].includes(props.type));
const canQuickRead = computed(() =>
  typeof props.emailRead === 'function' && !isTrash.value && props.showUnread && hasPerm('email:delete')
);
const canReplyForward = computed(() => ['star', 'archive', 'label'].includes(props.type));
const hasRowQuickActions = computed(() =>
  (isTrash.value && canDelete.value) || canArchive.value || canQuickRead.value || canDelete.value
);

const selectedCount = computed(() => emailList.filter(item => item.checked).length);
const isSelectMax = computed(() => selectedCount.value >= MAX_SELECT_COUNT);

const skeletonRows = computed(() => {
  if (firstLoad.value) return pagination.size;
  return Math.min(Math.max(emailList.length || pagination.size, 6), pagination.size);
});

const pageRangeStart = computed(() => {
  if (!total.value) return 0;
  return (pagination.page - 1) * pagination.size + 1;
});

const pageRangeEnd = computed(() => {
  if (!total.value) return 0;
  return Math.min(pagination.page * pagination.size, total.value);
});

function aiOf(item) {
  return aiStore.metaOf(item.emailId) || item.ai || null;
}

function hasSnippet(item) {
  const raw = item?.listText || item?.text || '';
  return Boolean(String(raw).trim());
}

function hasInlineTags(item) {
  return Boolean(
    (props.showLabels && (item.folder || item.labels?.length))
    || item.code
    || aiOf(item)?.phishingRisk === 'danger'
    || aiOf(item)?.phishingRisk === 'caution'
  );
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderHighlight(value) {
  const text = value == null ? '' : String(value);
  if (!text) return '\u200B';
  const keyword = props.highlightText?.trim();
  if (!keyword) return escapeHtml(text);
  const pattern = new RegExp(keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
  let html = '';
  let lastIndex = 0;
  for (const match of text.matchAll(pattern)) {
    const index = match.index ?? 0;
    html += escapeHtml(text.slice(lastIndex, index));
    html += `<mark class="search-hit">${escapeHtml(match[0])}</mark>`;
    lastIndex = index + match[0].length;
  }
  html += escapeHtml(text.slice(lastIndex));
  return html;
}

function getStatusMeta(status) {
  const map = {
    0: { icon: 'ic:round-mark-email-read', tone: 'success', content: t('received') },
    1: { icon: 'bi:send-arrow-up-fill', tone: 'success', content: t('sent') },
    2: { icon: 'bi:send-check-fill', tone: 'success', content: t('delivered') },
    3: { icon: 'bi:send-x-fill', tone: 'danger', content: t('bounced') },
    8: { icon: 'bi:send-x-fill', tone: 'danger', content: t('bounced') },
    4: { icon: 'bi:send-exclamation-fill', tone: 'warning', content: t('complained') },
    5: { icon: 'bi:send-arrow-up-fill', tone: 'warning', content: t('delayed') },
    6: { icon: 'mdi:email-lock', tone: 'muted', content: t('saving') },
    7: { icon: 'ic:round-mark-email-read', tone: 'warning', content: t('noRecipient') },
  };
  return map[status] || null;
}

// 代收/转发邮件：把「从哪个外部邮箱转发过来」整理成 chip 数据。
// 关联字段由后端 allList / allEmailLatest 的 forward_source join 提供，管理员不用再点开邮件才知道来源。
function forwardOriginOf(email) {
  const address = String(email?.forwardSourceEmail || '').trim();
  if (!address) return null;
  const meta = providerMeta(email.forwardSourceProvider);
  const providerLabel = meta?.labelKey ? t(meta.labelKey) : (meta?.label || '');
  return {
    address,
    providerLabel,
    color: email.forwardSourceColor || meta?.color || 'var(--el-color-primary)',
    icon: meta?.icon || 'mdi:email-sync-outline',
    title: t('forwardedFrom', { provider: providerLabel, email: address })
  };
}

function decorateEmail(email) {
  email.formatCreateTime = fromNow(email.createTime);
  email.statusMeta = getStatusMeta(email.status);
  email.accountEmail = email.type === 0 ? email.toEmail : email.sendEmail;
  email.hasSubject = Boolean(String(email.subject || '').trim());
  email.forwardOrigin = forwardOriginOf(email);
  applyHighlight(email);
  return email;
}

function applyHighlight(email) {
  email.nameHtml = renderHighlight(email.name || email.sendEmail || '-');
  email.subjectHtml = renderHighlight(email.subject);
  email.listHtml = renderHighlight(email.listText || email.text);
  email.userEmailHtml = renderHighlight(email.userEmail);
  email.accountEmailHtml = renderHighlight(email.accountEmail);
  email.forwardOriginHtml = renderHighlight(email.forwardSourceEmail);
}

function resetSelection() {
  checkAll.value = false;
  isIndeterminate.value = false;
  emailList.forEach(item => {
    item.checked = false;
  });
}

function updateCheckStatus() {
  const count = selectedCount.value;
  const atMax = count >= MAX_SELECT_COUNT;
  checkAll.value = emailList.length > 0 && (count === emailList.length || atMax);
  isIndeterminate.value = count > 0 && !checkAll.value;
}

function handleCheckAllChange(val) {
  if (val) {
    let count = 0;
    emailList.forEach(item => {
      if (count < MAX_SELECT_COUNT) {
        item.checked = true;
        count++;
      } else {
        item.checked = false;
      }
    });
  } else {
    emailList.forEach(item => {
      item.checked = false;
    });
  }
  isIndeterminate.value = false;
}

function toggleRowChecked(item) {
  if (!item.checked && isSelectMax.value) return;
  item.checked = !item.checked;
}

function buildPayload(rows) {
  const list = rows || [];
  if (props.thread) {
    return { threadKeys: list.map(item => item.threadKey).filter(Boolean) };
  }
  return list.map(item => item.emailId);
}

function scrollToTop() {
  savedScrollTop = 0;
  listBodyRef.value?.scrollTo({ top: 0 });
}

function onListScroll(e) {
  savedScrollTop = e.target.scrollTop;
  if (dropdownShow.value) {
    dropdownRef.value?.handleClose();
  }
}

async function fetchPage({ scrollTop = false } = {}) {
  const seq = ++requestSeq;
  loading.value = true;
  checkAll.value = false;
  isIndeterminate.value = false;
  const start = Date.now();
  const reqPage = pagination.page;
  const reqSize = pagination.size;

  try {
    const data = await props.getEmailList(reqPage, reqSize);

    if (seq !== requestSeq) {
      return false;
    }

    const duration = Date.now() - start;
    if (duration < 180) {
      await sleep(180 - duration);
      if (seq !== requestSeq) return false;
    }

    const rows = Array.isArray(data?.list) ? data.list : [];
    const totalCount = data?.total != null ? Number(data.total) : rows.length;

    // 当前页因删除/还原/取消归档等操作变空时自动回退到有效尾页
    if (rows.length === 0 && totalCount > 0 && pagination.page > 1) {
      const maxPage = Math.max(1, Math.ceil(totalCount / pagination.size));
      if (pagination.page !== maxPage) {
        pagination.page = maxPage;
        return fetchPage({ scrollTop });
      }
    }

    firstLoad.value = false;
    latestEmail.value = data?.latestEmail || null;
    total.value = totalCount;

    const mapped = rows.map(item => decorateEmail({
      ...item,
      checked: false,
      rightChecked: false,
    }));

    emailList.splice(0, emailList.length, ...mapped);

    if (scrollTop) {
      scrollToTop();
    }
    return true;
  } catch (e) {
    console.error(e);
    return false;
  } finally {
    if (seq === requestSeq) {
      loading.value = false;
    }
  }
}

async function handleRefresh() {
  const ok = await fetchPage({ scrollTop: true });
  if (ok) {
    emit('refresh-success');
  }
}

function refreshList(resetPage = true) {
  if (resetPage) {
    pagination.page = 1;
  }
  return fetchPage({ scrollTop: resetPage });
}

function reloadCurrentPage() {
  return fetchPage({ scrollTop: false });
}

function handlePageChange(page) {
  if (page === pagination.page) return;
  pagination.page = page;
  void fetchPage({ scrollTop: true });
}

function handleSizeChange(size) {
  if (size === pagination.size) return;
  pagination.size = size;
  pagination.page = 1;
  void fetchPage({ scrollTop: true });
}

function deleteEmail(emailIds) {
  const ids = Array.isArray(emailIds) ? emailIds : [];
  if (!ids.length) return;
  const hit = emailList.some(item => ids.includes(item.emailId));
  if (hit) {
    resetSelection();
    void fetchPage();
  } else if (total.value > 0) {
    total.value = Math.max(0, total.value - ids.length);
  }
}

function addItem(raw) {
  if (!raw?.emailId) return false;

  if (raw.emailId > (latestEmail.value?.emailId || 0)) {
    latestEmail.value = {
      emailId: raw.emailId,
      accountId: raw.accountId,
      userId: raw.userId,
    };
  }

  const exists = emailList.some(item => item.emailId === raw.emailId);
  if (exists) return false;

  if (pagination.page === 1) {
    const item = decorateEmail({
      ...raw,
      checked: false,
      rightChecked: false,
    });
    const insertIdx = emailList.findIndex(row => row.emailId < item.emailId);
    if (insertIdx === -1) {
      emailList.push(item);
    } else {
      emailList.splice(insertIdx, 0, item);
    }
    if (emailList.length > pagination.size) {
      emailList.length = pagination.size;
    }
  }

  total.value += 1;
  return true;
}

function jumpDetails(email) {
  if (dropdownShow.value) {
    dropdownRef.value?.handleClose();
    return;
  }

  if (!dropdownCloseLock.value) {
    const sel = window.getSelection();
    if (sel?.toString().trim()) {
      return;
    }
  }

  if (selectedCount.value > 0) {
    toggleRowChecked(email);
    return;
  }

  emit('jump', email);
}

function handleContextmenu(event, email) {
  if (rightClickEmail.value.rightChecked) {
    rightClickEmail.value.rightChecked = false;
  }
  const { clientX, clientY } = event;
  position.value = DOMRect.fromRect({ x: clientX, y: clientY });
  event.preventDefault();
  dropdownRef.value?.handleOpen();
  rightClickEmail.value = email;
  rightClickEmail.value.rightChecked = true;
}

function onDropdownVisibleChange(visible) {
  dropdownShow.value = visible;
  dropdownCloseLock.value = true;
  window.setTimeout(() => {
    dropdownCloseLock.value = false;
  }, 400);
  if (!visible && rightClickEmail.value.rightChecked) {
    rightClickEmail.value.rightChecked = false;
  }
}

async function copyCode(code) {
  try {
    await navigator.clipboard.writeText(code);
    ElMessage({
      message: t('copySuccessMsg'),
      type: 'success',
      plain: true
    });
  } catch (err) {
    console.error(`${t('copyFailMsg')}:`, err);
    ElMessage({
      message: t('copyFailMsg'),
      type: 'error',
      plain: true
    });
  }
}

function starChange(email) {
  if (!email) return;
  if (!email.isStar) {
    if (!props.allowStar || typeof props.starAdd !== 'function') return;
    email.isStar = 1;
    props.starAdd(email.emailId).then(() => {
      email.isStar = 1;
      props.starSuccess?.(email);
    }).catch(e => {
      console.error(e);
      email.isStar = 0;
    });
  } else {
    if (typeof props.starCancel !== 'function') return;
    email.isStar = 0;
    props.starCancel(email.emailId).then(() => {
      email.isStar = 0;
      props.cancelSuccess?.(email);
    }).catch(e => {
      console.error(e);
      email.isStar = 1;
    });
  }
}

function adjustUnreadLocal(rows, unread) {
  if (props.thread) return;
  rows.forEach(row => {
    if (unread === 0) {
      if (row.unread === EmailUnreadEnum.READ) {
        emailStore.adjustUnread(row.accountId, 1);
      }
    } else if (row.unread === EmailUnreadEnum.UNREAD) {
      emailStore.adjustUnread(row.accountId, -1);
    }
  });
}

function localRead(rows, unread = 1) {
  const ids = new Set(rows.map(item => item.emailId));
  emailList.forEach(email => {
    if (!ids.has(email.emailId)) return;
    email.unread = unread === 0 ? EmailUnreadEnum.UNREAD : EmailUnreadEnum.READ;
    if (unread !== 0) {
      email.checked = false;
    }
  });
}

function markRowsRead(rows, unread = 1) {
  if (!rows?.length || typeof props.emailRead !== 'function') return;
  const payload = buildPayload(rows);
  adjustUnreadLocal(rows, unread);
  localRead(rows, unread);
  if (unread === 0) {
    ElMessage({ message: t('markAsUnreadSuccess'), type: 'success', plain: true });
  }
  Promise.resolve(props.emailRead(payload, unread))
    .catch(e => console.error(e))
    .finally(() => emailStore.refreshUnread(0));
}

function handleReadSelected(unread = 1) {
  const rows = emailList.filter(item => item.checked);
  if (!rows.length) return;
  markRowsRead(rows, unread);
}

function archiveRows(rows, archived) {
  if (!rows?.length || typeof props.emailArchive !== 'function') return;
  props.emailArchive(buildPayload(rows), archived).then(() => {
    emailStore.refreshUnread();
    ElMessage({
      message: archived ? t('archiveSuccess') : t('unarchiveSuccess'),
      type: 'success',
      plain: true
    });
    void fetchPage();
  }).catch(e => console.error(e));
}

function handleArchiveSelected(archived) {
  const rows = emailList.filter(item => item.checked);
  if (!rows.length) return;
  archiveRows(rows, archived);
}

function openLabelDialog(mode, rows) {
  labelDialogRows = rows || emailList.filter(item => item.checked);
  if (!labelDialogRows.length) return;
  labelDialogMode.value = mode;
  labelTarget.value = buildPayload(labelDialogRows);
  labelDialogShow.value = true;
}

function onLabelDone(result) {
  const rows = labelDialogRows;
  if (result?.mode === 'label') {
    const changed = labelStore.tags.filter(item => result.labelIds?.includes(item.labelId));
    rows.forEach(row => {
      const current = Array.isArray(row.labels) ? row.labels : [];
      if (result.action === 'remove') {
        row.labels = current.filter(item => !result.labelIds?.includes(item.labelId));
      } else {
        const merged = [...current];
        changed.forEach(item => {
          if (!merged.some(label => label.labelId === item.labelId)) {
            merged.push({ labelId: item.labelId, name: item.name, color: item.color, type: item.type });
          }
        });
        row.labels = merged;
      }
    });
  } else if (result?.mode === 'folder') {
    const folder = labelStore.folders.find(item => item.labelId === result.labelId) || null;
    rows.forEach(row => {
      row.folder = folder ? { labelId: folder.labelId, name: folder.name, color: folder.color, type: folder.type } : null;
    });
  }
  labelDialogRows = [];
  if (props.type === 'label') {
    void fetchPage();
  }
}

function restoreEmails(emailIds) {
  if (!props.restore || !emailIds?.length) return;
  props.restore(emailIds).then(() => {
    ElMessage({
      message: t('restoreEmailSuccessMsg'),
      type: 'success',
      plain: true
    });
    void fetchPage();
    emailStore.refreshUnread();
    emailStore.emailScroll?.refreshList?.();
    emailStore.sendScroll?.refreshList?.();
  }).catch(e => console.error(e));
}

function handleRestoreSelected() {
  const ids = emailList.filter(item => item.checked).map(item => item.emailId);
  restoreEmails(ids);
}

function executeDelete(rows) {
  const emailIds = rows.map(item => item.emailId);
  const payload = props.thread ? buildPayload(rows) : emailIds;
  const permanent = isTrash.value;
  return props.emailDelete(payload).then(() => {
    ElMessage({
      message: permanent ? t('deletePermanentlySuccessMsg') : t('delSuccessMsg'),
      type: 'success',
      plain: true
    });
    if (!props.thread) {
      ignoreNextDeleteWatch = true;
      emailStore.deleteIds = emailIds;
    }
    void fetchPage();
    emailStore.refreshUnread();
  });
}

function deleteOne(row) {
  if (!row?.emailId || !canDelete.value) return;
  const permanent = isTrash.value;
  if (props.type === 'all-email' || permanent) {
    ElMessageBox.confirm(permanent ? t('deletePermanentlyConfirm') : t('delOneEmailConfirm'), {
      confirmButtonText: t('confirm'),
      cancelButtonText: t('cancel'),
      type: 'warning',
    }).then(() => executeDelete([row])).catch(() => {});
    return;
  }
  void executeDelete([row]);
}

function handleDeleteSelected() {
  if (!canDelete.value) return;
  const rows = emailList.filter(item => item.checked);
  if (!rows.length) return;
  const permanent = isTrash.value;

  ElMessageBox.confirm(permanent ? t('deletePermanentlySelected') : t('delEmailsConfirm'), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    type: 'warning',
  }).then(() => executeDelete(rows)).catch(() => {});
}

function openReply(email) {
  const fullEmail = emailStore.detailMap[email.emailId];
  if (!fullEmail) return;
  uiStore.writerRef?.openReply(fullEmail);
}

function openForward(email) {
  const fullEmail = emailStore.detailMap[email.emailId];
  if (!fullEmail) return;
  uiStore.writerRef?.openForward(fullEmail);
}

function handleResize() {
  isMobile.value = window.innerWidth <= 1024;
}

function handleWheel() {
  if (dropdownShow.value) {
    dropdownRef.value?.handleClose();
  }
}

watch(
  () => emailList.map(item => item.checked),
  () => {
    if (emailList.length > 0) {
      updateCheckStatus();
    } else {
      checkAll.value = false;
      isIndeterminate.value = false;
    }
  },
  { deep: true }
);

watch(() => props.highlightText, () => {
  emailList.forEach(applyHighlight);
});

watch(
  () => emailStore.deleteIds,
  (ids) => {
    if (ignoreNextDeleteWatch) {
      ignoreNextDeleteWatch = false;
      return;
    }
    if (!Array.isArray(ids) || !ids.length) return;
    const hit = emailList.some(item => ids.includes(item.emailId));
    if (hit) {
      resetSelection();
      void fetchPage();
    }
  }
);

watch(() => emailStore.cancelStarEmailId, (id) => {
  emailList.forEach(email => {
    if (email.emailId === id) {
      email.isStar = 0;
    }
  });
});

watch(() => emailStore.addStarEmailId, (id) => {
  emailList.forEach(email => {
    if (email.emailId === id) {
      email.isStar = 1;
    }
  });
});

watch(() => settingStore.lang, () => {
  emailList.forEach(decorateEmail);
});

onActivated(() => {
  requestAnimationFrame(() => {
    if (listBodyRef.value) {
      listBodyRef.value.scrollTop = savedScrollTop;
    }
  });
});

onMounted(() => {
  window.addEventListener('resize', handleResize);
  window.addEventListener('wheel', handleWheel);
  void fetchPage();

  timeRefreshTimer = window.setInterval(() => {
    emailList.forEach(item => {
      item.formatCreateTime = fromNow(item.createTime);
    });
  }, 60 * 1000);
});

onBeforeUnmount(() => {
  window.removeEventListener('resize', handleResize);
  window.removeEventListener('wheel', handleWheel);
  if (timeRefreshTimer) {
    window.clearInterval(timeRefreshTimer);
    timeRefreshTimer = null;
  }
});

defineExpose({
  refreshList,
  reloadCurrentPage,
  deleteEmail,
  addItem,
  emailList,
  firstLoad,
  latestEmail,
  total,
  pagination,
});
</script>

<style scoped lang="scss">
:deep(.search-hit) {
  background-color: var(--search-hit-background);
  color: inherit;
  padding: 0 2px;
  border-radius: 3px;
}

.paginated-mail-page {
  display: grid;
  grid-template-rows: auto 1fr auto;
  height: 100%;
  width: 100%;
  overflow: hidden;
  background: var(--el-bg-color);
  color: var(--el-text-color-primary);
}

/* 顶部操作栏 */
.toolbar {
  display: flex;
  align-items: center;
  height: 48px;
  padding-right: 20px;
  border-bottom: 1px solid var(--el-border-color-lighter);
  background: var(--el-bg-color);
  flex-shrink: 0;

  @media (max-width: 1024px) {
    padding-right: 14px;
  }
}

.check-col,
.row-check {
  width: 48px;
  align-self: stretch;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;

  @media (max-width: 1024px) {
    width: 42px;
  }

  :deep(.el-checkbox) {
    height: auto;
    margin: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  :deep(.el-checkbox__input) {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    line-height: 1;
  }

  :deep(.el-checkbox__label) {
    display: none;
    padding: 0;
  }
}

.toolbar-actions {
  display: flex;
  align-items: center;
  gap: 4px;
  flex: 1;
  min-width: 0;
}

.icon-btn,
:deep(.icon-btn) {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--regular-text-color);
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease;

  &:hover:not(:disabled) {
    background: var(--el-fill-color-light);
    color: var(--el-text-color-primary);
  }

  &.is-active {
    background: var(--el-color-primary-light-9);
    color: var(--el-color-primary);
  }

  &.is-danger:hover:not(:disabled) {
    background: rgba(239, 68, 68, 0.1);
    color: #ef4444;
  }

  &:disabled {
    cursor: default;
    opacity: 0.5;
  }

  &.is-spinning svg {
    animation: spin 0.7s linear infinite;
  }
}

@keyframes spin {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}

.toolbar-divider {
  width: 1px;
  height: 16px;
  background: var(--el-border-color-light);
  margin: 0 4px;
}

.selected-pill {
  font-size: 12px;
  font-weight: 600;
  padding: 2px 10px;
  border-radius: 999px;
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.toolbar-right {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
}

.total-badge {
  font-size: 12px;
  color: var(--el-text-color-secondary);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

/* 列表主体 */
.list-body {
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  background: var(--el-bg-color);
}

.email-list {
  display: flex;
  flex-direction: column;
}

.email-row {
  display: flex;
  align-items: center;
  min-height: 54px;
  background: var(--el-bg-color);
  border-bottom: 1px solid var(--el-border-color-lighter);
  cursor: pointer;
  transition: background-color 0.14s ease, box-shadow 0.14s ease;

  &.has-meta {
    min-height: 64px;
  }

  @media (pointer: coarse) {
    user-select: none;
  }

  .row-check :deep(.el-checkbox) {
    opacity: 0.55;
    transition: opacity 0.14s ease;
  }

  .row-check :deep(.el-checkbox__inner) {
    background-color: transparent;
    border-color: var(--dark-border);
  }

  .row-check :deep(.el-checkbox.is-checked) {
    opacity: 1;

    .el-checkbox__inner {
      background-color: var(--el-color-primary);
      border-color: var(--el-color-primary);
    }
  }

  &.is-unread {
    .sender-name,
    .subject-text,
    .row-time,
    .mobile-time {
      font-weight: 600;
      color: var(--el-text-color-primary);
    }
  }

  @media (hover: hover) {
    &:not(.skeleton-row):hover {
      background: var(--el-fill-color-lighter);

      .row-check :deep(.el-checkbox) {
        opacity: 1;
      }

      .row-star {
        opacity: 0.9;
      }

      .row-actions {
        opacity: 1;
        pointer-events: auto;
      }

      &:has(.row-actions .quick-btn) .row-time,
      &:has(.row-actions .quick-btn) .thread-unread {
        opacity: 0;
      }
    }
  }

  &.is-context-active,
  &.is-context-active:hover {
    background: var(--el-fill-color-light);
  }

  &.is-checked,
  &.is-checked:hover {
    background: var(--el-color-primary-light-9);
    box-shadow: inset 3px 0 0 var(--el-color-primary);

    .row-check :deep(.el-checkbox) {
      opacity: 1;
    }
  }

  &.skeleton-row {
    cursor: default;
  }
}

.row-star {
  width: 28px;
  height: 28px;
  margin-right: 6px;
  border-radius: 7px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--secondary-text-color);
  opacity: 0.5;
  cursor: pointer;
  flex-shrink: 0;
  transition: opacity 0.14s ease, background-color 0.14s ease;

  &:hover {
    opacity: 1;
    background: var(--el-fill-color-light);
  }

  &.is-starred {
    opacity: 1;
  }

  &.is-skeleton-star {
    cursor: default;
    opacity: 0.35;
  }

  @media (max-width: 1024px) {
    display: none;
  }
}

.star-filled {
  color: #f4b400;
}

.row-main {
  flex: 1;
  min-width: 0;
  display: grid;
  grid-template-columns: 204px minmax(0, 1fr) minmax(92px, auto);
  align-items: center;
  column-gap: 16px;
  padding: 10px 20px 10px 4px;

  @media (max-width: 1024px) {
    grid-template-columns: minmax(0, 1fr);
    row-gap: 4px;
    padding: 11px 14px 11px 2px;
  }
}

/* 发件人与状态列 */
.col-sender {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.status-badge {
  width: 24px;
  height: 24px;
  border-radius: 7px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;

  &.tone-success {
    color: #16a34a;
    background: rgba(34, 197, 94, 0.12);
  }

  &.tone-danger {
    color: #ef4444;
    background: rgba(239, 68, 68, 0.12);
  }

  &.tone-warning {
    color: #d97706;
    background: rgba(245, 158, 11, 0.14);
  }

  &.tone-muted {
    color: #64748b;
    background: rgba(148, 163, 184, 0.16);
  }
}

.unread-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--el-color-primary);
  flex-shrink: 0;
}

.sender-name {
  flex: 1;
  min-width: 0;
  font-size: 13.5px;
  font-weight: 500;
  color: var(--el-text-color-primary);
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  line-height: 20px;
}

.thread-count {
  display: inline-flex;
  align-items: center;
  font-size: 11.5px;
  color: var(--secondary-text-color);
  flex-shrink: 0;
  font-variant-numeric: tabular-nums;
}

.mobile-star-badge {
  display: none;
  align-items: center;
  flex-shrink: 0;

  @media (max-width: 1024px) {
    display: inline-flex;
  }
}

.mobile-time {
  display: none;
  font-size: 12px;
  color: var(--secondary-text-color);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
  margin-left: auto;
  flex-shrink: 0;

  @media (max-width: 1024px) {
    display: inline-block;
  }
}

/* 主题、摘要与元数据列 */
.col-content {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.content-primary {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  line-height: 20px;

  @media (max-width: 1024px) {
    flex-direction: column;
    align-items: stretch;
    gap: 3px;
  }
}

.inline-tags {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
  max-width: 38%;
  overflow: hidden;

  @media (max-width: 1024px) {
    max-width: 100%;
  }
}

.folder-chip,
.label-chip {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  max-width: 104px;
  height: 19px;
  padding: 0 6px;
  border-radius: 5px;
  font-size: 11px;
  font-weight: 500;
  flex-shrink: 0;
  white-space: nowrap;
  overflow: hidden;

  .chip-text {
    overflow: hidden;
    text-overflow: ellipsis;
  }
}

.label-chip {
  background: color-mix(in srgb, var(--chip-color, var(--el-color-primary)) 15%, transparent);
  color: color-mix(in srgb, var(--chip-color, var(--el-color-primary)) 82%, var(--el-text-color-primary));
}

.folder-chip {
  background: color-mix(in srgb, var(--el-color-warning) 15%, transparent);
  color: color-mix(in srgb, var(--el-color-warning) 80%, var(--el-text-color-primary));
}

.label-more {
  font-size: 11px;
  color: var(--secondary-text-color);
  flex-shrink: 0;
}

.code-tag {
  display: inline-flex;
  align-items: center;
  max-width: 150px;
  height: 19px;
  padding: 0 7px;
  border-radius: 5px;
  background: var(--code-tag-bg);
  border: 1px solid var(--code-tag-border);
  color: var(--code-tag-color);
  font-size: 11px;
  font-weight: 600;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  cursor: pointer;
  flex-shrink: 0;
  transition: filter 0.14s ease;

  &:hover {
    filter: brightness(0.95);
  }
}

.ai-risk-tag {
  display: inline-flex;
  align-items: center;
  height: 19px;
  padding: 0 6px;
  border-radius: 5px;
  font-size: 10.5px;
  font-weight: 600;
  flex-shrink: 0;
  background: color-mix(in srgb, var(--el-color-danger) 14%, transparent);
  color: var(--el-color-danger);

  &.caution {
    background: color-mix(in srgb, var(--el-color-warning) 16%, transparent);
    color: var(--el-color-warning);
  }
}

.subject-line {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-size: 13.5px;
  color: var(--el-text-color-secondary);

  @media (max-width: 1024px) {
    display: flex;
    flex-direction: column;
    white-space: normal;
    gap: 2px;
  }
}

.subject-text {
  color: var(--el-text-color-primary);
  font-weight: 500;

  &.is-empty {
    color: var(--secondary-text-color);
    font-weight: 400;
  }

  @media (max-width: 1024px) {
    display: block;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
}

.snippet-wrap {
  color: var(--el-text-color-secondary);
  font-weight: 400;
  font-size: 13px;

  @media (max-width: 1024px) {
    display: block;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    font-size: 12.5px;
  }
}

.snippet-sep {
  margin: 0 6px;
  opacity: 0.55;

  @media (max-width: 1024px) {
    display: none;
  }
}

.ai-sparkle-icon {
  display: inline-block;
  vertical-align: -1.5px;
  margin-right: 3px;
  color: var(--el-color-primary);
}

.content-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  column-gap: 14px;
  row-gap: 2px;
  font-size: 12px;
  line-height: 17px;
  color: var(--secondary-text-color);
}

.meta-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  max-width: 260px;

  > svg {
    flex-shrink: 0;
    opacity: 0.75;
  }

  > span {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
}

/* 转发来源：全部邮件列表里唯一带颜色的元信息，管理员一眼能看出这封信是从哪个外部邮箱转来的 */
.forward-origin {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  max-width: 340px;
  height: 19px;
  padding: 0 6px;
  border-radius: 5px;
  font-size: 12px;
  line-height: 1;
  font-weight: 600;
  color: color-mix(in srgb, var(--origin-color, var(--el-color-primary)) 82%, #000 18%);
  background: color-mix(in srgb, var(--origin-color, var(--el-color-primary)) 13%, transparent);
  border: 1px solid color-mix(in srgb, var(--origin-color, var(--el-color-primary)) 38%, transparent);
  cursor: pointer;
  transition: background-color 0.14s ease, border-color 0.14s ease;

  > svg {
    flex-shrink: 0;
  }

  .forward-origin-label {
    flex-shrink: 0;
    font-weight: 500;
    opacity: 0.9;
  }

  .forward-origin-address {
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    font-variant-numeric: tabular-nums;
  }

  .forward-origin-copy {
    flex-shrink: 0;
    opacity: 0;
    transition: opacity 0.14s ease;
  }

  @media (hover: hover) {
    &:hover {
      background: color-mix(in srgb, var(--origin-color, var(--el-color-primary)) 20%, transparent);
      border-color: color-mix(in srgb, var(--origin-color, var(--el-color-primary)) 55%, transparent);

      .forward-origin-copy {
        opacity: 0.8;
      }
    }
  }
}

/* 深色主题下 provider 颜色偏暗，提亮文字保证对比度 */
html.dark .forward-origin {
  color: color-mix(in srgb, var(--origin-color, var(--el-color-primary)) 70%, #fff 30%);
}

.deleted-tag {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 0 6px;
  height: 17px;
  border-radius: 4px;
  font-size: 11px;
  color: var(--el-text-color-secondary);
  background: var(--el-fill-color-light);
}

/* 右侧时间与快捷操作 */
.col-right {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
  height: 32px;
  white-space: nowrap;

  @media (max-width: 1024px) {
    display: none;
  }
}

.thread-unread {
  min-width: 16px;
  height: 16px;
  padding: 0 4px;
  border-radius: 8px;
  background: var(--el-color-primary);
  color: #fff;
  font-size: 10.5px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition: opacity 0.14s ease;
}

.row-time {
  font-size: 12px;
  color: var(--secondary-text-color);
  font-variant-numeric: tabular-nums;
  transition: opacity 0.14s ease;
}

.row-actions {
  position: absolute;
  right: 0;
  top: 50%;
  transform: translateY(-50%);
  display: inline-flex;
  align-items: center;
  gap: 2px;
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.14s ease;
}

.quick-btn {
  width: 30px;
  height: 30px;
  border-radius: 8px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--regular-text-color);
  cursor: pointer;
  transition: background-color 0.14s ease, color 0.14s ease;

  &:hover {
    background: var(--el-fill-color-light);
    color: var(--el-text-color-primary);
  }

  &.is-danger:hover {
    background: rgba(239, 68, 68, 0.1);
    color: #ef4444;
  }
}

/* 骨架屏 */
.skeleton-dot {
  width: 24px;
  height: 24px;
  border-radius: 7px;
  background: var(--el-fill-color-light);
  flex-shrink: 0;
}

.skeleton-sender {
  flex: 1;
  display: flex;
  align-items: center;
}

.skeleton-subject {
  width: 68%;
  height: 13px;
  display: block;

  @media (max-width: 1024px) {
    width: 82%;
  }
}

.skeleton-meta-row {
  display: flex;
  gap: 14px;
  margin-top: 7px;
}

:deep(.el-skeleton__item) {
  border-radius: 4px;
}

/* 空状态 */
.empty-state {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100%;
  min-height: 260px;
  background: var(--el-bg-color);
}

/* 底部分页栏 */
.pagination-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 52px;
  padding: 8px 20px;
  border-top: 1px solid var(--el-border-color-lighter);
  background: var(--el-bg-color);
  flex-shrink: 0;

  @media (max-width: 767px) {
    justify-content: center;
    padding: 8px 12px;
  }
}

.pagination-info {
  font-size: 12.5px;
  color: var(--el-text-color-secondary);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;

  @media (max-width: 767px) {
    display: none;
  }
}

.mobile-pagination {
  display: none;

  @media (max-width: 767px) {
    display: inline-flex;
  }
}

.desktop-pagination {
  @media (max-width: 767px) {
    display: none;
  }
}

.pagination-bar :deep(.el-pagination) {
  --el-pagination-border-radius: 7px;
  --el-pagination-button-bg-color: var(--el-fill-color-lighter);
  --el-pagination-hover-color: var(--el-color-primary);
  gap: 2px;

  .el-select {
    width: 96px;
  }

  .el-select__wrapper {
    border-radius: 7px;
    box-shadow: 0 0 0 1px var(--el-border-color-light) inset;
  }

  .btn-prev,
  .btn-next,
  .el-pager li {
    border-radius: 7px;
    font-weight: 500;
    font-variant-numeric: tabular-nums;
    min-width: 28px;
    height: 28px;
    line-height: 28px;
  }
}

/* 右键菜单项 */
.right-dropdown-item {
  display: flex;
  align-items: center;
  gap: 9px;
  font-size: 13.5px;

  &.danger-item {
    color: #ef4444;
  }
}
</style>
