<template>
  <div class="email-container" :style="{ '--email-row-height': `${itemHeight}px` }">
    <div class="header-actions">
      <div class="header-check">
        <el-checkbox
            v-model="checkAll"
            :indeterminate="isIndeterminate"
            :disabled="!emailList.length || loading"
            @change="handleCheckAllChange"
        />
      </div>

      <div class="header-left" :style="'padding-left:' + actionLeft">
        <el-tooltip :content="$t('refresh')" placement="bottom" :show-after="400">
          <button type="button" class="action-btn" :class="{ 'is-spinning': loading }" @click="refresh" :aria-label="$t('refresh')">
            <Icon icon="ion:reload" width="16" height="16" />
          </button>
        </el-tooltip>

        <slot name="actions"></slot>

        <slot name="first"></slot>
      </div>

      <div v-if="selectedCount > 0" class="header-bulk">
        <span class="action-divider"></span>
        <span class="selected-pill">{{ $t('selectedCount', { count: selectedCount }) }}</span>
        <el-tooltip v-if="isTrash && hasPerm('email:delete')" :content="$t('restoreSelected')" placement="bottom" :show-after="400">
          <button type="button" class="action-btn" @click="handleRestoreSelected" :aria-label="$t('restoreSelected')">
            <Icon icon="mdi:restore" width="18" height="18" />
          </button>
        </el-tooltip>
        <el-tooltip v-if="canArchive" :content="$t('archive')" placement="bottom" :show-after="400">
          <button type="button" class="action-btn" @click="handleArchive(1)" :aria-label="$t('archive')">
            <Icon icon="mdi:archive-arrow-down-outline" width="18" height="18" />
          </button>
        </el-tooltip>
        <el-tooltip v-if="canArchive && props.archivedMode" :content="$t('unarchive')" placement="bottom" :show-after="400">
          <button type="button" class="action-btn" @click="handleArchive(0)" :aria-label="$t('unarchive')">
            <Icon icon="mdi:archive-arrow-up-outline" width="18" height="18" />
          </button>
        </el-tooltip>
        <el-tooltip v-if="canLabel" :content="$t('labels')" placement="bottom" :show-after="400">
          <button type="button" class="action-btn" @click="openLabelDialog('label')" :aria-label="$t('labels')">
            <Icon icon="mdi:label-multiple-outline" width="18" height="18" />
          </button>
        </el-tooltip>
        <el-tooltip v-if="canLabel" :content="$t('folders')" placement="bottom" :show-after="400">
          <button type="button" class="action-btn" @click="openLabelDialog('folder')" :aria-label="$t('folders')">
            <Icon icon="mdi:folder-move-outline" width="18" height="18" />
          </button>
        </el-tooltip>
        <el-tooltip v-if="!isTrash && showUnread && hasPerm('email:delete')" :content="$t('markAsRead')" placement="bottom" :show-after="400">
          <button type="button" class="action-btn" @click="handleRead(1)" :aria-label="$t('markAsRead')">
            <Icon icon="fluent:mail-read-20-regular" width="18" height="18" />
          </button>
        </el-tooltip>
        <el-tooltip v-if="!isTrash && showUnread && hasPerm('email:delete')" :content="$t('markAsUnread')" placement="bottom" :show-after="400">
          <button type="button" class="action-btn" @click="handleRead(0)" :aria-label="$t('markAsUnread')">
            <Icon icon="fluent:mail-unread-20-regular" width="18" height="18" />
          </button>
        </el-tooltip>
        <el-tooltip v-if="hasPerm('email:delete')" :content="isTrash ? $t('deletePermanently') : $t('delete')" placement="bottom" :show-after="400">
          <button type="button" class="action-btn action-btn-danger" @click="handleDelete" :aria-label="isTrash ? $t('deletePermanently') : $t('delete')">
            <Icon :icon="isTrash ? 'mdi:delete-forever-outline' : 'uiw:delete'" width="15" height="15" />
          </button>
        </el-tooltip>
      </div>

      <div class="header-right">
        <span class="email-count" v-if="total">{{ $t('emailCount', { total: total }) }}</span>
        <el-tooltip v-if="showAccountIcon && hasPerm('account:query')" :content="$t('toggleAccountPanel')" placement="bottom" :show-after="400">
          <button
            type="button"
            class="action-btn account-toggle-btn"
            :class="{ 'is-active': accountShow }"
            @click="changeAccountShow"
            :aria-label="$t('toggleAccountPanel')"
            :aria-expanded="accountShow"
            aria-controls="mailbox-panel"
          >
            <Icon width="18" height="18" icon="mdi:mailbox-outline" />
          </button>
        </el-tooltip>
      </div>
    </div>

    <div ref="scroll" class="scroll">
      <UseVirtualList
        ref="scrollbarRef"
        @scroll="onScroll"
        :list="list"
        :options="{ itemHeight: itemHeight, overscan: 15 }"
        class="virtual"
        style="height: 100%"
        v-if="!loading && emailList.length > 0"
        :key="keyCount"
      >
        <template #default="{ data: item }">
          <div
            :class="[
              'email-row',
              props.type,
              {
                'right-checked': item.rightChecked,
                'is-unread': item.unread === EmailUnreadEnum.UNREAD && showUnread
              }
            ]"
            :data-checked="item.checked"
            @click="jumpDetails(item)"
            v-if="!item.expand"
            :key="item.emailId"
            @contextmenu="handleContextmenu($event, item)"
          >
            <el-checkbox
              :class="props.type === 'all-email' ? 'all-email-checkbox' : 'checkbox'"
              v-model="item.checked"
              :disabled="!item.checked && isSelectMax"
              @click.stop
            />

            <button
              v-if="showStar"
              type="button"
              @click.stop="starChange(item)"
              class="pc-star"
              :class="{ 'is-starred': item.isStar }"
              :aria-label="$t('star')"
            >
              <Icon v-if="item.isStar" class="star-filled" icon="mdi:star" width="18" height="18"/>
              <Icon v-else icon="mdi:star-outline" width="18" height="18"/>
            </button>
            <div v-else class="star-spacer"></div>

            <div class="title">
              <div class="email-sender" :class="{ 'has-status': showStatus }">
                <div class="email-status" v-if="showStatus">
                  <el-tooltip v-if="item.statusIcon" effect="dark" :content="item.statusIcon.content">
                    <Icon :icon="item.statusIcon.icon" :style="`color: ${item.statusIcon.color}`" width="15" height="15"/>
                  </el-tooltip>
                  <div class="del-status" v-if="item.isDel && item.status !== 6 && !isTrash">
                    <el-tooltip effect="dark" :content="item.isDelContent">
                      <Icon class="icon" icon="mdi:email-remove" width="15" height="15"/>
                    </el-tooltip>
                  </div>
                </div>
                <div v-else></div>
                <span class="name">
                  <span class="name-inner">
                    <span class="unread" v-if="isMobile && (item.unread === EmailUnreadEnum.UNREAD && showUnread)" />
                    <slot name="name" :email="item"><span v-html="item.nameHtml"></span></slot>
                  </span>
                  <span
                    v-if="sourceChip(item)"
                    class="source-chip"
                    :style="{ '--chip-color': sourceChip(item).color }"
                    :title="sourceChip(item).title"
                  >{{ sourceChip(item).label }}</span>
                  <span class="thread-count" v-if="item.threadCount > 1" :title="$t('threadMessages', { count: item.threadCount })">
                    {{ item.threadCount }}
                  </span>
                  <span class="mobile-star-badge">
                    <Icon v-if="item.isStar" class="star-filled" icon="mdi:star" width="16" height="16"/>
                  </span>
                </span>
                <span class="phone-time">{{ item.formatCreateTime }}</span>
              </div>

              <div class="email-body-col">
                <div class="email-text">
                  <div
                    class="inline-badges"
                    v-if="(showLabels && (item.folder || item.labels?.length)) || item.code || aiOf(item)?.phishingRisk === 'danger' || aiOf(item)?.phishingRisk === 'caution'"
                  >
                    <span class="folder-chip" v-if="showLabels && item.folder">
                      <Icon icon="mdi:folder-outline" width="11" height="11" />
                      <span class="chip-text">{{ item.folder.name }}</span>
                    </span>
                    <span
                      class="label-chip"
                      v-for="label in (showLabels ? (item.labels || []).slice(0, 3) : [])"
                      :key="label.labelId"
                      :style="{ '--chip-color': label.color || 'var(--el-color-primary)' }"
                    >
                      <span class="chip-text">{{ label.name }}</span>
                    </span>
                    <span class="label-more" v-if="showLabels && (item.labels || []).length > 3">+{{ item.labels.length - 3 }}</span>
                    <span v-if="item.code" class="code-tag" :title="$t('copyCode')" @click.stop="copyCode(item.code)">
                      {{ t('codeLabel') }}{{ item.code }}
                    </span>
                    <span v-if="aiOf(item)?.phishingRisk === 'danger'" class="ai-risk-tag">{{ $t('aiRiskShort') }}</span>
                    <span v-else-if="aiOf(item)?.phishingRisk === 'caution'" class="ai-risk-tag caution">{{ $t('aiCautionShort') }}</span>
                  </div>

                  <div class="subject-snippet">
                    <span class="subject-text">
                      <slot name="subject" :email="item">
                        <span v-html="item.subjectHtml"></span>
                      </slot>
                    </span>
                    <span v-if="aiOf(item)?.summary" class="snippet-wrap ai-snippet">
                      <span class="snippet-sep"> - </span>
                      <Icon class="ai-sparkle-icon" icon="mdi:creation" width="12" height="12" />
                      <span class="email-content">{{ aiOf(item).summary }}</span>
                    </span>
                    <span v-else-if="hasSnippet(item)" class="snippet-wrap">
                      <span class="snippet-sep"> - </span>
                      <span class="email-content" v-html="item.listHtml"></span>
                    </span>
                  </div>
                </div>

                <div class="user-info" v-if="showUserInfo">
                  <div class="user">
                    <Icon icon="mynaui:user" width="14" height="14"/>
                    <span v-html="item.userEmailHtml"></span>
                  </div>
                  <div class="account">
                    <Icon icon="mdi-light:email" width="14" height="14"/>
                    <span v-html="item.accountEmailHtml"></span>
                  </div>
                </div>
              </div>
            </div>

            <div class="email-right" :style="showUserInfo ? 'align-self: start; padding-top: 8px;' : ''">
              <span class="thread-unread" v-if="item.threadCount > 1 && item.threadUnread > 0">{{ item.threadUnread }}</span>
              <span class="email-time">{{ item.formatCreateTime }}</span>
              <div
                v-if="props.type !== 'draft' && selectedCount === 0 && hasRowQuickActions"
                class="row-quick-actions"
                @click.stop
              >
                <el-tooltip
                  v-if="isTrash && hasPerm('email:delete')"
                  :content="$t('restore')"
                  placement="top"
                  :show-after="350"
                >
                  <button type="button" class="quick-btn" @click="restoreEmail(item.emailId)" :aria-label="$t('restore')">
                    <Icon icon="mdi:restore" width="17" height="17" />
                  </button>
                </el-tooltip>
                <el-tooltip
                  v-if="canArchive"
                  :content="props.archivedMode ? $t('unarchive') : $t('archive')"
                  placement="top"
                  :show-after="350"
                >
                  <button type="button" class="quick-btn" @click="archiveRows([item])" :aria-label="props.archivedMode ? $t('unarchive') : $t('archive')">
                    <Icon :icon="props.archivedMode ? 'mdi:archive-arrow-up-outline' : 'mdi:archive-arrow-down-outline'" width="17" height="17" />
                  </button>
                </el-tooltip>
                <el-tooltip
                  v-if="canQuickDelete"
                  :content="isTrash ? $t('deletePermanently') : $t('delete')"
                  placement="top"
                  :show-after="350"
                >
                  <button type="button" class="quick-btn quick-btn-danger" @click="rightDelete(item)" :aria-label="isTrash ? $t('deletePermanently') : $t('delete')">
                    <Icon :icon="isTrash ? 'mdi:delete-forever-outline' : 'mdi:trash-can-outline'" width="17" height="17" />
                  </button>
                </el-tooltip>
                <el-tooltip
                  v-if="canQuickRead && item.unread === EmailUnreadEnum.UNREAD"
                  :content="$t('markAsRead')"
                  placement="top"
                  :show-after="350"
                >
                  <button type="button" class="quick-btn" @click="emailRead(item, 1)" :aria-label="$t('markAsRead')">
                    <Icon icon="mdi:email-open-outline" width="17" height="17" />
                  </button>
                </el-tooltip>
                <el-tooltip
                  v-else-if="canQuickRead"
                  :content="$t('markAsUnread')"
                  placement="top"
                  :show-after="350"
                >
                  <button type="button" class="quick-btn" @click="emailRead(item, 0)" :aria-label="$t('markAsUnread')">
                    <Icon icon="mdi:email-mark-as-unread" width="17" height="17" />
                  </button>
                </el-tooltip>
              </div>
            </div>
          </div>

          <skeletonBlock
            v-else-if="item.expand === 'loading'"
            :rows="1"
            :showStar="showStar"
            :accountShow="accountShow"
            :showStatus="showStatus"
            :showUserInfo="showUserInfo"
            :type="type"
          />
          <div class="noLoading" v-else-if="item.expand === 'noMoreData'">
            <span>{{ $t('noMoreData') }}</span>
          </div>
        </template>
      </UseVirtualList>

      <skeletonBlock
        v-if="firstLoad && showFirstLoading"
        :rows="20"
        :showStar="showStar"
        :accountShow="accountShow"
        :showStatus="showStatus"
        :showUserInfo="showUserInfo"
        :type="type"
      />
      <skeletonBlock
        v-if="loading"
        :rows="skeletonRows"
        :showStar="showStar"
        :accountShow="accountShow"
        :showStatus="showStatus"
        :showUserInfo="showUserInfo"
        :type="type"
      />
      <div class="empty" v-if="noLoading && emailList.length === 0 && !loading">
        <el-empty :image-size="isMobile ? 100 : 120" :description="emptyText || $t('noMessagesFound')"/>
      </div>
    </div>

    <el-dropdown
        ref="dropdownRef"
        @visible-change="visibleChange"
        :virtual-ref="triggerRef"
        :show-arrow="false"
        :popper-options="{
          modifiers: [{ name: 'offset', options: { offset: [0, 0] } }],
        }"
        virtual-triggering
        trigger="contextmenu"
        placement="bottom-start"
    >
      <template #dropdown>
        <el-dropdown-menu>
          <el-dropdown-item v-if="rightClickEmail.code" @click="copyCode(rightClickEmail.code)">
            <template #default>
              <div class="right-dropdown-item">
                <Icon icon="fluent-color:clipboard-24" width="18" height="18" />
                <span>{{ t('copyCode') }}</span>
              </div>
            </template>
          </el-dropdown-item>
          <el-dropdown-item v-if="['email'].includes(props.type)" @click="emailRead(rightClickEmail, 1)">
            <template #default>
              <div class="right-dropdown-item">
                <Icon icon="fluent:mail-read-20-regular" width="18" height="18" />
                <span>{{ t('markAsRead') }}</span>
              </div>
            </template>
          </el-dropdown-item>
          <el-dropdown-item v-if="showUnread && rightClickEmail.unread === EmailUnreadEnum.READ" @click="emailRead(rightClickEmail, 0)">
            <template #default>
              <div class="right-dropdown-item">
                <Icon icon="fluent:mail-unread-20-regular" width="18" height="18" />
                <span>{{ t('markAsUnread') }}</span>
              </div>
            </template>
          </el-dropdown-item>
          <el-dropdown-item v-if="canArchive" @click="archiveRows([rightClickEmail])">
            <template #default>
              <div class="right-dropdown-item">
                <Icon :icon="props.archivedMode ? 'mdi:archive-arrow-up-outline' : 'mdi:archive-arrow-down-outline'" width="18" height="18" />
                <span>{{ props.archivedMode ? t('unarchive') : t('archive') }}</span>
              </div>
            </template>
          </el-dropdown-item>
          <el-dropdown-item v-if="canLabel" @click="openLabelDialog('label', [rightClickEmail])">
            <template #default>
              <div class="right-dropdown-item">
                <Icon icon="mdi:label-multiple-outline" width="18" height="18" />
                <span>{{ t('labels') }}</span>
              </div>
            </template>
          </el-dropdown-item>
          <el-dropdown-item v-if="canLabel" @click="openLabelDialog('folder', [rightClickEmail])">
            <template #default>
              <div class="right-dropdown-item">
                <Icon icon="mdi:folder-move-outline" width="18" height="18" />
                <span>{{ t('moveToFolder') }}</span>
              </div>
            </template>
          </el-dropdown-item>
          <el-dropdown-item v-if="isTrash && hasPerm('email:delete')" @click="restoreEmail(rightClickEmail.emailId)">
            <template #default>
              <div class="right-dropdown-item">
                <Icon icon="mdi:restore" width="17" height="17" />
                <span>{{ t('restore') }}</span>
              </div>
            </template>
          </el-dropdown-item>
          <el-dropdown-item v-if="['email','star'].includes(props.type)" @click="openReply(rightClickEmail)">
            <template #default>
              <div class="right-dropdown-item">
                <Icon icon="fluent-mdl2:reply" width="16" height="16" />
                <span>{{ t('reply') }}</span>
              </div>
            </template>
          </el-dropdown-item>
          <el-dropdown-item v-if="['email','send', 'star'].includes(props.type)" @click="openForward(rightClickEmail)">
            <template #default>
              <div class="right-dropdown-item">
                <Icon icon="iconoir:arrow-up-right" width="17" height="17" />
                <span>{{ t('forward') }}</span>
              </div>
            </template>
          </el-dropdown-item>
          <el-dropdown-item v-if="['email','send', 'star'].includes(props.type)" @click="starChange(rightClickEmail)">
            <template #default>
              <div class="right-dropdown-item">
                <Icon icon="solar:star-line-duotone" width="17" height="17"/>
                <span>{{ t('star') }}</span>
              </div>
            </template>
          </el-dropdown-item>
          <el-dropdown-item v-if="props.type === 'all-email'" @click="handleSearch('user', rightClickEmail.userEmail)">
            <template #default>
              <div class="right-dropdown-item">
                <Icon icon="iconoir:search" width="17" height="17" />
                <span>{{ t('searchUser') }}</span>
              </div>
            </template>
          </el-dropdown-item>
          <el-dropdown-item v-if="props.type === 'all-email'" @click="handleSearch('account', rightClickEmail.toEmail)">
            <template #default>
              <div class="right-dropdown-item">
                <Icon icon="iconoir:search" width="17" height="17" />
                <span>{{ t('searchEmail') }}</span>
              </div>
            </template>
          </el-dropdown-item>
          <el-dropdown-item v-if="props.type === 'all-email'" @click="handleSearch('name', rightClickEmail.name)">
            <template #default>
              <div class="right-dropdown-item">
                <Icon icon="iconoir:search" width="17" height="17" />
                <span>{{ t('searchSender') }}</span>
              </div>
            </template>
          </el-dropdown-item>
          <el-dropdown-item @click="rightDelete(rightClickEmail)">
            <template #default>
              <div class="right-dropdown-item danger-item">
                <Icon :icon="isTrash ? 'mdi:delete-forever-outline' : 'uiw:delete'" width="15" height="16" />
                <span>{{ isTrash ? t('deletePermanently') : t('delete') }}</span>
              </div>
            </template>
          </el-dropdown-item>
        </el-dropdown-menu>
      </template>
    </el-dropdown>

    <mailLabelDialog
      v-model="labelDialogShow"
      :mode="labelDialogMode"
      :target="labelTarget"
      @done="onLabelDone"
    />
  </div>
</template>

<script setup>
import { Icon } from "@iconify/vue";
import skeletonBlock from "@/components/email-scroll/skeleton/index.vue"
import mailLabelDialog from "@/components/mail-label-dialog/index.vue"
import { computed, onActivated, reactive, ref, watch, nextTick, onMounted, onUnmounted } from "vue";
import { useEmailStore } from "@/store/email.js";
import { useUiStore } from "@/store/ui.js";
import { useLabelStore } from "@/store/label.js";
import { useAiStore } from "@/store/ai.js";
import { useForwardSourceStore } from "@/store/forward-source.js";
import { providerMeta } from "@/enums/forward-source-enum.js";
import { hasPerm } from "@/perm/perm.js";
import { sleep } from "@/utils/time-utils.js"
import { fromNow } from "@/utils/day.js";
import { useI18n } from "vue-i18n";
import { ElMessage, ElMessageBox } from "element-plus";
import { EmailUnreadEnum } from "@/enums/email-enum.js";
import { UseVirtualList } from '@vueuse/components'

const props = defineProps({
  getEmailList: Function,
  emailDelete: Function,
  emailRead: Function,
  emailArchive: Function,
  starAdd: Function,
  starCancel: Function,
  cancelSuccess: Function,
  starSuccess: Function,
  restore: Function,
  // 会话视图：行按 threadKey 聚合，批量操作也按 threadKey 提交
  thread: {
    type: Boolean,
    default: false
  },
  // 当前列表是否已归档（决定归档/取消归档按钮）
  archivedMode: {
    type: Boolean,
    default: false
  },
  // 列表行是否展示标签/文件夹
  showLabels: {
    type: Boolean,
    default: false
  },
  actionLeft: {
    type: String,
    default: '0'
  },
  timeSort: {
    type: Number,
    default: 0,
  },
  showStatus: {
    type: Boolean,
    default: false
  },
  showAccountIcon: {
    type: Boolean,
    default: true,
  },
  showUserInfo: {
    type: Boolean,
    default: false
  },
  // 合并收件箱下按 accountId 渲染代收来源徽章
  showSourceBadge: {
    type: Boolean,
    default: false
  },
  showStar: {
    type: Boolean,
    default: true
  },
  allowStar: {
    type: Boolean,
    default: true
  },
  type: {
    type: String,
    default: 'email'
  },
  showFirstLoading: {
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
  }
})

const emit = defineEmits(['jump', 'refresh-before', 'refresh-success', 'delete-draft', 'right-search'])

const { t } = useI18n()
const uiStore = useUiStore();
const emailStore = useEmailStore();
const labelStore = useLabelStore();
const aiStore = useAiStore();
const forwardSourceStore = useForwardSourceStore();

// 「全部收取」下把 accountId 映射回代收来源，一眼分辨这是 QQ 还是 Gmail 代收来的。
function sourceChip(item) {
  if (!props.showSourceBadge) return null
  const source = forwardSourceStore.sourceOf(item?.accountId)
  if (!source) return null
  const meta = providerMeta(source.provider)
  return {
    label: meta.label,
    color: source.color || meta.color,
    title: `${source.displayName || meta.label}${source.sourceEmail ? ' · ' + source.sourceEmail : ''}`
  }
}

// 列表项优先用 WS 推送的最新元数据，其次用列表接口自带的 ai。
function aiOf(item) {
  return aiStore.metaOf(item.emailId) || item.ai || null
}
const loading = ref(false);
const followLoading = ref(false);
const noLoading = ref(false);
const emailList = reactive([])
const expandList = reactive([])
const total = ref(0);
const checkAll = ref(false);
const isIndeterminate = ref(false);
const scroll = ref(null)
const firstLoad = ref(true)
let scrollTop = 0
const latestEmail = ref(null)
const scrollbarRef = ref(null)
const isMacOS = /Mac/.test(navigator.platform) && navigator.maxTouchPoints <= 1
let activeListRequest = null
let isMobile = ref(innerWidth < 1367)
let skeletonRows = 0
const timePaddingRight = ref('16px');
const keyCount = ref(0);
const dropdownRef = ref(null);
const dropdownCloseLock = ref(false);
const dropdownShow = ref(false);
const rightClickEmail = ref({});
const MAX_SELECT_COUNT = 95;
const checkedEmailCount = ref(0);
const selectedCount = computed(() => emailList.filter(item => item.checked).length);
const isSelectMax = computed(() => checkedEmailCount.value >= MAX_SELECT_COUNT);
const isTrash = computed(() => props.type === 'trash');
const canQuickDelete = computed(() => props.type === 'all-email' || hasPerm('email:delete'));
const canArchive = computed(() => typeof props.emailArchive === 'function' && ['email', 'star', 'archive', 'label'].includes(props.type));
const canLabel = computed(() => ['email', 'star', 'archive', 'label'].includes(props.type));
const canQuickRead = computed(() => typeof props.emailRead === 'function' && !isTrash.value && props.showUnread && hasPerm('email:delete'));
const hasRowQuickActions = computed(() => (isTrash.value && hasPerm('email:delete')) || canArchive.value || canQuickDelete.value || canQuickRead.value);

function hasSnippet(item) {
  const raw = item?.listText || item?.text || '';
  return Boolean(String(raw).trim());
}
const labelDialogShow = ref(false)
const labelDialogMode = ref('label')
const labelTarget = ref({ emailIds: [], threadKeys: [] })
let labelDialogRows = []
let timer = null

const position = ref(
  DOMRect.fromRect({ x: 0, y: 0 })
)

const triggerRef = ref({
  getBoundingClientRect() {
    return position.value;
  }
})

const queryParam = reactive({
  size: 25
});

defineExpose({
  refreshList,
  deleteEmail,
  addItem,
  handleList,
  emailList,
  firstLoad,
  latestEmail,
  noLoading,
  total
})

const handleResize = () => {
  isMobile.value = innerWidth < 1367
  // 窗口变高后一屏可能又放得下全部已加载邮件，需要继续补拉下一页。
  nextTick(fillViewport)
}

const handleWheel = () => {
  if (dropdownShow.value) {
    dropdownRef.value?.handleClose();
  }
}

onActivated(() => {
  requestAnimationFrame(() => {
    const index = scrollTop / itemHeight.value
    scrollbarRef.value?.scrollTo(index);
  })
})

onMounted(() => {
  window.addEventListener('resize', handleResize)
  window.addEventListener('wheel', handleWheel)
  timer = setInterval(() => {
    emailList.forEach(email => {
      email.formatCreateTime = fromNow(email.createTime);
    })
  }, 1000 * 60);
})

onUnmounted(() => {
  clearInterval(timer)
  window.removeEventListener('resize', handleResize)
  window.removeEventListener('wheel', handleWheel)
})

getEmailList()

// 滚动时直接按真实 DOM 距离判断是否到底，而不是只监听 arrivedState.bottom 的变化。
// 旧逻辑在「触发一次加载后 bottom 一直为 true」时不会再触发，导致第三页永远加载不出来。
function onScroll(e) {
  scrollTop = e.target.scrollTop;
  maybeLoadMore(e.target)
}

function bottomPreloadOffset() {
  return isMobile.value ? 2200 : 1500
}

function maybeLoadMore(el) {
  if (!el || loading.value || activeListRequest || noLoading.value) return
  if (el.scrollHeight - el.scrollTop - el.clientHeight > bottomPreloadOffset()) return
  loadData()
}

// 大屏（如 4K）一屏就能放下整页邮件时，容器没有滚动条，也就不会有 scroll 事件，
// 需要在每次加载完成后按真实 DOM 尺寸检查：内容不够一屏就继续补拉下一页。
async function fillViewport() {
  if (loading.value || activeListRequest || noLoading.value) return
  await nextTick()
  const el = scrollbarRef.value?.$el
  if (!el || emailList.length === 0) return
  if (el.scrollHeight > el.clientHeight + itemHeight.value * 2) return
  await getEmailList()
}

const list = computed(() => {
  return [...emailList, ...expandList]
})

const itemHeight = computed(() => {
  if (props.type === 'all-email') {
    return isMobile.value ? 124 : 60;
  }
  if (props.showLabels) {
    return isMobile.value ? 90 : 40;
  }
  return isMobile.value ? 84 : 40;
})

watch(emailList, () => {
  updateHasScrollbar();
})

watch(scrollbarRef, () => {
  updateHasScrollbar();
})

watch(itemHeight, () => {
  keyCount.value++
})

watch(followLoading, (isFollowLoading) => {
  if (isFollowLoading) {
    expandList.push({
      emailId: 0,
      expand: 'loading'
    })
  } else {
    const index = expandList.findIndex(item => item.expand === 'loading')
    if (index > -1) expandList.splice(index, 1);
  }
});

watch(noLoading, (isNoLoading) => {
  if (isNoLoading) {
    expandList.push({
      emailId: 0,
      expand: 'noMoreData'
    })
  } else {
    const index = expandList.findIndex(item => item.expand === 'noMoreData')
    if (index > -1) expandList.splice(index, 1);
  }
})

watch(
  () => emailList.map(item => item.checked),
  () => {
    if (emailList.length > 0) {
      updateCheckStatus();
    } else {
      checkedEmailCount.value = 0
      checkAll.value = false
      isIndeterminate.value = false
    }
  },
  { deep: true }
);

watch(() => emailStore.deleteIds, () => {
  if (emailStore.deleteIds) {
    deleteEmail(emailStore.deleteIds)
  }
})

watch(() => emailStore.cancelStarEmailId, () => {
  emailList.forEach(email => {
    if (email.emailId === emailStore.cancelStarEmailId) {
      email.isStar = 0
    }
  })
})

watch(() => emailStore.addStarEmailId, () => {
  emailList.forEach(email => {
    if (email.emailId === emailStore.addStarEmailId) {
      email.isStar = 1
    }
  })
})

function openReply(email) {
  const fullEmail = emailStore.detailMap[email.emailId]
  if (!fullEmail) return
  uiStore.writerRef.openReply(fullEmail)
}

function openForward(email) {
  const fullEmail = emailStore.detailMap[email.emailId]
  if (!fullEmail) return
  uiStore.writerRef.openForward(fullEmail)
}

function visibleChange(e) {
  dropdownShow.value = e;
  dropdownCloseLock.value = true;
  setTimeout(() => {
    dropdownCloseLock.value = false;
  }, 1500)

  if (!e && rightClickEmail.value.rightChecked) {
    rightClickEmail.value.rightChecked = false
  }
}

const handleContextmenu = (event, email) => {
  if (props.type === 'draft') {
    return
  }

  if (rightClickEmail.value.rightChecked) {
    rightClickEmail.value.rightChecked = false
  }

  const { clientX, clientY } = event
  position.value = DOMRect.fromRect({
    x: clientX,
    y: clientY,
  })
  event.preventDefault();
  dropdownRef.value?.handleOpen();

  rightClickEmail.value = email;
  rightClickEmail.value.rightChecked = true
}

function updateHasScrollbar() {
  nextTick(() => {
    if (isMacOS) {
      timePaddingRight.value = '16px'
      return
    }

    const doc = document.querySelector('.virtual');
    if (doc) {
      if (doc.scrollHeight > doc.clientHeight) {
        timePaddingRight.value = '8px';
      } else {
        timePaddingRight.value = '16px'
      }
    }
  })
}

function getSkeletonRows() {
  if (emailList.length > 20) return skeletonRows = 20
  if (emailList.length === 0) return skeletonRows = 1
  skeletonRows = emailList.length
}

const accountShow = computed(() => uiStore.accountShow)

function starChange(email) {
  if (!email.isStar) {
    if (!props.allowStar) return;
    email.isStar = 1;
    props.starAdd(email.emailId).then(() => {
      email.isStar = 1;
      props.starSuccess(email)
    }).catch(e => {
      console.error(e)
      email.isStar = 0
    })
  } else {
    email.isStar = 0;
    props.starCancel(email.emailId).then(() => {
      email.isStar = 0;
      props.cancelSuccess?.(email)
    }).catch(e => {
      console.error(e)
      email.isStar = 1;
    })
  }
}

function changeAccountShow() {
  uiStore.accountShow = !uiStore.accountShow;
}

// 已读/未读：先本地更新，等服务端写入成功后再刷新角标（提前请求会拿到旧数字）。
function markRead(payload, unread) {
  if (typeof props.emailRead !== 'function') {
    return Promise.resolve()
  }
  return Promise.resolve(props.emailRead(payload, unread))
    .catch(e => console.error(e))
    .finally(() => emailStore.refreshUnread(0))
}

// 本地乐观调整角标；会话模式下未读数是聚合值，交给服务端刷新校准。
function adjustUnreadLocal(rows, unread) {
  if (props.thread) return
  rows.forEach(row => {
    if (unread === 0) {
      if (row.unread === EmailUnreadEnum.READ) {
        emailStore.adjustUnread(row.accountId, 1)
      }
    } else if (row.unread === EmailUnreadEnum.UNREAD) {
      emailStore.adjustUnread(row.accountId, -1)
    }
  })
}

const handleRead = (unread = 1) => {
  const rows = emailList.filter(item => item.checked)
  if (!rows.length) return
  const payload = buildPayload(rows)
  adjustUnreadLocal(rows, unread)
  localRead(rows, unread);
  markRead(payload, unread)
}

function emailRead(row, unread = 1) {
  const rows = Array.isArray(row) ? row : [row]
  const payload = buildPayload(rows)
  adjustUnreadLocal(rows, unread)
  localRead(rows, unread);
  if (unread === 0) {
    ElMessage({ message: t('markAsUnreadSuccess'), type: 'success', plain: true })
  }
  markRead(payload, unread)
}

// 会话模式下列表行只带 threadKey，批量操作按 threadKey 展开到整条会话。
function buildPayload(rows) {
  const list = rows || []
  if (props.thread) {
    return { threadKeys: list.map(item => item.threadKey).filter(Boolean) }
  }
  return list.map(item => item.emailId)
}

function localRead(rows, unread = 1) {
  const ids = new Set(rows.map(item => item.emailId))
  emailList.forEach(email => {
    if (!ids.has(email.emailId)) return
    email.unread = unread === 0 ? EmailUnreadEnum.UNREAD : EmailUnreadEnum.READ
    if (unread !== 0) {
      email.checked = false
    }
  })
}

function archiveRows(rows) {
  if (!props.emailArchive || !rows?.length) return
  const archived = props.archivedMode ? 0 : 1
  props.emailArchive(buildPayload(rows), archived).then(() => {
    rows.forEach(row => deleteEmail([row.emailId]))
    emailStore.refreshUnread()
    ElMessage({
      message: archived ? t('archiveSuccess') : t('unarchiveSuccess'),
      type: 'success',
      plain: true
    })
    if (emailList.length < queryParam.size && !noLoading.value) {
      getEmailList()
    }
  }).catch(e => console.error(e))
}

function handleArchive(archived) {
  if (!props.emailArchive) return
  const rows = emailList.filter(item => item.checked)
  if (!rows.length) return
  props.emailArchive(buildPayload(rows), archived).then(() => {
    rows.forEach(row => deleteEmail([row.emailId]))
    emailStore.refreshUnread()
    ElMessage({
      message: archived ? t('archiveSuccess') : t('unarchiveSuccess'),
      type: 'success',
      plain: true
    })
    if (emailList.length < queryParam.size && !noLoading.value) {
      getEmailList()
    }
  }).catch(e => console.error(e))
}

function openLabelDialog(mode, rows) {
  labelDialogRows = rows || emailList.filter(item => item.checked)
  if (!labelDialogRows.length) return
  labelDialogMode.value = mode
  labelTarget.value = buildPayload(labelDialogRows)
  labelDialogShow.value = true
}

function onLabelDone(result) {
  // 先把行上的标签/文件夹同步到本地，避免整页刷新丢滚动位置。
  const rows = labelDialogRows
  if (result?.mode === 'label') {
    const changed = labelStore.tags.filter(item => result.labelIds?.includes(item.labelId))
    rows.forEach(row => {
      const current = Array.isArray(row.labels) ? row.labels : []
      if (result.action === 'remove') {
        row.labels = current.filter(item => !result.labelIds?.includes(item.labelId))
      } else {
        const merged = [...current]
        changed.forEach(item => {
          if (!merged.some(label => label.labelId === item.labelId)) {
            merged.push({ labelId: item.labelId, name: item.name, color: item.color, type: item.type })
          }
        })
        row.labels = merged
      }
    })
  } else if (result?.mode === 'folder') {
    const folder = labelStore.folders.find(item => item.labelId === result.labelId) || null
    rows.forEach(row => {
      row.folder = folder ? { labelId: folder.labelId, name: folder.name, color: folder.color, type: folder.type } : null
    })
  }

  labelDialogRows = []

  // 标签/文件夹列表里，标签被移除后这封邮件就不该再出现在当前列表。
  if (props.type === 'label') {
    refreshList()
  }
}

function rightDelete(row) {
  const permanent = isTrash.value;
  const emailId = typeof row === 'number' ? row : row.emailId
  const payload = typeof row === 'number' ? [row] : buildPayload([row])
  const remove = () => props.emailDelete(payload).then(() => {
    ElMessage({
      message: permanent ? t('deletePermanentlySuccessMsg') : t('delSuccessMsg'),
      type: 'success',
      plain: true
    })
    if (props.thread) {
      deleteEmail([emailId])
    } else {
      emailStore.deleteIds = [emailId];
    }
    emailStore.refreshUnread()
  })

  if (props.type === 'all-email' || permanent) {
    ElMessageBox.confirm(permanent ? t('deletePermanentlyConfirm') : t('delOneEmailConfirm'), {
      confirmButtonText: t('confirm'),
      cancelButtonText: t('cancel'),
      type: 'warning'
    }).then(remove)
    return;
  }

  remove()
}

function restoreEmail(emailId) {
  restoreEmails([emailId])
}

function handleRestoreSelected() {
  restoreEmails(getSelectedMailsIds())
}

function restoreEmails(emailIds) {
  if (!props.restore || !emailIds?.length) return
  props.restore(emailIds).then(() => {
    ElMessage({
      message: t('restoreEmailSuccessMsg'),
      type: 'success',
      plain: true
    })
    deleteEmail(emailIds)
    emailStore.refreshUnread()
    // 还原后让收件箱/已发送尽快看到这封邮件。
    emailStore.emailScroll?.refreshList?.()
    emailStore.sendScroll?.refreshList?.()
  }).catch(e => console.error(e))
}

function handleSearch(type, value) {
  emit('right-search', type, value);
}

async function copyCode(code) {
  try {
    await navigator.clipboard.writeText(code);
    ElMessage({
      message: t('copySuccessMsg'),
      type: 'success',
      plain: true
    })
  } catch (err) {
    console.error(`${t('copyFailMsg')}:`, err);
    ElMessage({
      message: t('copyFailMsg'),
      type: 'error',
      plain: true
    })
  }
}

function handleDelete() {
  if (props.type === 'draft') {
    ElMessageBox.confirm(t('delEmailsConfirm'), {
      confirmButtonText: t('confirm'),
      cancelButtonText: t('cancel'),
      type: 'warning'
    }).then(() => {
      const draftIds = getSelectedDraftsIds();
      emit('delete-draft', draftIds);
    })
    return;
  }

  const permanent = isTrash.value;
  ElMessageBox.confirm(permanent ? t('deletePermanentlySelected') : t('delEmailsConfirm'), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    type: 'warning'
  }).then(() => {
    const rows = emailList.filter(item => item.checked)
    const emailIds = rows.map(item => item.emailId)
    const payload = props.thread ? buildPayload(rows) : emailIds
    props.emailDelete(payload).then(() => {
      ElMessage({
        message: permanent ? t('deletePermanentlySuccessMsg') : t('delSuccessMsg'),
        type: 'success',
        plain: true
      })
      if (props.thread) {
        deleteEmail(emailIds)
      } else {
        emailStore.deleteIds = emailIds;
      }
      emailStore.refreshUnread()
    })
  })
}

function deleteEmail(emailIds) {
  emailIds.forEach(emailId => {
    emailList.forEach((item, index) => {
      if (emailId === item.emailId) {
        emailList.splice(index, 1);
      }
    })
  })
  if (emailList.length < queryParam.size && !noLoading.value) {
    getEmailList()
  } else {
    // 删除后内容可能又不足一屏，继续补拉下一页。
    nextTick(fillViewport)
  }
}

function addItem(email) {
  const existIndex = emailList.findIndex(item => item.emailId === email.emailId)
  if (existIndex > -1) {
    return false;
  }

  email.formatCreateTime = fromNow(email.formatCreateTime);

  if (props.timeSort) {
    if (noLoading.value) {
      handleList([email]);
      emailList.push(email);
    }

    if (email.emailId > latestEmail.value?.emailId) {
      latestEmail.value = email
    }

    total.value++
    return true;
  }

  const index = emailList.findIndex(item => item.emailId < email.emailId)
  if (index !== -1) {
    handleList([email]);
    emailList.splice(index, 0, email);
  } else {
    if (noLoading.value) {
      handleList([email]);
      emailList.push(email);
    }
  }

  if (email.emailId > latestEmail.value?.emailId) {
    latestEmail.value = email
  }

  total.value++
  return true;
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
    emailList.forEach(item => item.checked = false);
  }
  isIndeterminate.value = false;
}

function getSelectedMailsIds() {
  return emailList.filter(item => item.checked).map(item => item.emailId);
}

function getSelectedDraftsIds() {
  return emailList.filter(item => item.checked).map(item => item.draftId);
}

function updateCheckStatus() {
  const checkedCount = emailList.filter(item => item.checked).length;
  checkedEmailCount.value = checkedCount;
  const atMax = checkedCount >= MAX_SELECT_COUNT;
  checkAll.value = emailList.length > 0 && (checkedCount === emailList.length || atMax);
  isIndeterminate.value = checkedCount > 0 && !checkAll.value;
}

function toggleRowChecked(email) {
  if (!email.checked && isSelectMax.value) {
    return
  }
  email.checked = !email.checked
}

function jumpDetails(email) {
  if (dropdownShow.value) {
    dropdownRef.value.handleClose();
    return;
  }

  if (!dropdownCloseLock.value) {
    const sel = window.getSelection();
    if (sel.toString().trim()) {
      return
    }
  }

  if (checkedEmailCount.value > 0) {
    toggleRowChecked(email)
    return
  }

  emit('jump', email)
}

async function getEmailList(refresh = false, reset = false) {
  if (!refresh && (activeListRequest || loading.value || noLoading.value)) return false

  const request = Symbol()
  activeListRequest = request
  const emailId = refresh ? 0 : (emailList.at(-1)?.emailId ?? 0)
  if (refresh) {
    getSkeletonRows()
    scrollTop = 0
  }
  if (reset) {
    emailList.length = 0
    latestEmail.value = null
    total.value = 0
    noLoading.value = false
  }
  loading.value = refresh || emailList.length === 0
  followLoading.value = !loading.value
  const start = Date.now()
  let loaded = false

  try {
    const data = await props.getEmailList(emailId, queryParam.size)
    const duration = Date.now() - start
    if (duration < 300 && !emailId) {
      await sleep(300 - duration)
    }
    if (activeListRequest !== request) return false

    const list = data.list.map(item => ({
      ...item,
      checked: false
    }));

    if (refresh) {
      emailList.length = 0
    }

    latestEmail.value = data.latestEmail
    handleList(list);
    emailList.push(...list);
    if (refresh) scrollbarRef.value?.scrollTo(0);

    noLoading.value = props.type === 'draft' || data.list.length < queryParam.size;
    followLoading.value = !noLoading.value;

    total.value = data.total;
    loaded = true
    return true;
  } catch (error) {
    if (activeListRequest === request) console.error(error)
    return false
  } finally {
    if (activeListRequest === request) {
      firstLoad.value = false
      loading.value = false
      activeListRequest = null
      // 4K 等大屏下内容可能不足一屏，加载成功后主动把视口填满。
      if (loaded) nextTick(fillViewport)
    }
  }
}

function handleList(list) {
  list.forEach(email => {
    email.formatCreateTime = fromNow(email.createTime);
    email.test = t('received')
    const statusIconMap = {
      0: { icon: 'ic:round-mark-email-read', color: '#22c55e', content: t('received') },
      1: { icon: 'bi:send-arrow-up-fill', color: '#22c55e', content: t('sent') },
      2: { icon: 'bi:send-check-fill', color: '#22c55e', content: t('delivered') },
      3: { icon: 'bi:send-x-fill', color: '#ef4444', content: t('bounced') },
      8: { icon: 'bi:send-x-fill', color: '#ef4444', content: t('bounced') },
      4: { icon: 'bi:send-exclamation-fill', color: '#f59e0b', content: t('complained') },
      5: { icon: 'bi:send-arrow-up-fill', color: '#f59e0b', content: t('delayed') },
      6: { icon: 'mdi:email-lock', color: '#94a3b8', content: t('saving') },
      7: { icon: 'ic:round-mark-email-read', color: '#f59e0b', content: t('noRecipient') },
    };

    if (email.isDel) {
      email.isDelContent = t('selectDeleted');
    }
    email.statusIcon = statusIconMap[email.status];
    applyHighlight(email);
  })
}

function applyHighlight(email) {
  email.nameHtml = renderHighlight(email.name);
  email.subjectHtml = renderHighlight(email.subject);
  email.listHtml = renderHighlight(email.listText || email.text);
  email.userEmailHtml = renderHighlight(email.userEmail);
  email.accountEmailHtml = renderHighlight(email.type === 0 ? email.toEmail : email.sendEmail);
}

watch(() => props.highlightText, () => {
  emailList.forEach(applyHighlight);
})

function refresh() {
  emit('refresh-before')
  if (props.skeleton) {
    scrollbarRef.value.setScrollTop(0)
  }
  checkAll.value = false;
  isIndeterminate.value = false;
  getEmailList(true).then(ok => {
    if (ok) emit('refresh-success')
  }).catch(() => {})
}

function refreshList(reset = false) {
  checkAll.value = false;
  isIndeterminate.value = false;
  return getEmailList(true, reset)
}

function loadData() {
  getEmailList()
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function renderHighlight(value) {
  const text = value == null ? '' : String(value)
  if (!text) return '\u200B'
  const keyword = props.highlightText?.trim()
  if (!keyword) return escapeHtml(text)
  const pattern = new RegExp(keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi')
  let html = ''
  let lastIndex = 0
  for (const match of text.matchAll(pattern)) {
    const index = match.index ?? 0
    html += escapeHtml(text.slice(lastIndex, index))
    html += `<mark class="search-hit">${escapeHtml(match[0])}</mark>`
    lastIndex = index + match[0].length
  }
  html += escapeHtml(text.slice(lastIndex))
  return html
}
</script>

<style lang="scss" scoped>
:deep(.search-hit) {
  background-color: var(--search-hit-background);
  color: inherit;
  padding: 0 2px;
  border-radius: 3px;
}

.email-container {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: auto minmax(0, 1fr);
  padding: 0;
  font-size: 14px;
  color: var(--el-text-color-primary);
  overflow: hidden;
  height: 100%;
  background: var(--el-bg-color);
}

.header-actions {
  display: flex;
  align-items: center;
  height: 44px;
  padding: 0 14px;
  gap: 8px;
  box-shadow: inset 0 -1px 0 0 var(--email-row-divider);
  background: var(--el-bg-color);

  .header-check {
    display: flex;
    align-items: center;
  }

  .header-left {
    display: flex;
    align-items: center;
    gap: 4px;
    flex: 1;
    min-width: 0;

    &:has(+ .header-bulk) {
      flex: 0 1 auto;
    }
  }

  .header-bulk {
    display: flex;
    align-items: center;
    gap: 4px;
    margin-right: auto;
  }

  .header-right {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-shrink: 0;

    .email-count {
      font-size: 12px;
      color: var(--secondary-text-color);
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }
  }

  @media (max-width: 1024px) {
    flex-wrap: wrap;
    min-height: 44px;
    height: auto;
    padding: 4px 10px;
    column-gap: 6px;
    row-gap: 0;

    .header-left:has(+ .header-bulk) {
      flex: 1;
    }

    .header-right {
      gap: 4px;
    }

    .header-bulk {
      order: 1;
      flex: 0 0 100%;
      flex-wrap: wrap;
      gap: 2px 4px;
      padding: 1px 0 3px;
    }

    .action-divider {
      display: none;
    }

    .action-btn {
      width: 28px;
    }
  }
}

.action-btn {
  width: 32px;
  height: 32px;
  flex-shrink: 0;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--email-row-icon-color);
  cursor: pointer;
  transition: background-color 0.14s ease, color 0.14s ease;

  &:hover {
    background: var(--email-row-action-hover);
    color: var(--el-text-color-primary);
  }

  &.is-active {
    background: var(--el-color-primary-light-9);
    color: var(--el-color-primary);
  }

  &.action-btn-danger:hover {
    background: rgba(239, 68, 68, 0.1);
    color: #ef4444;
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

.action-divider {
  width: 1px;
  height: 16px;
  background: var(--light-border-color);
  margin: 0 2px;
}

.selected-pill {
  font-size: 12px;
  font-weight: 600;
  padding: 2px 9px;
  border-radius: 999px;
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.scroll {
  margin: 0;
  height: 100%;
  overflow: hidden;
  background: var(--email-read-background);

  .virtual {
    will-change: scroll-position;
  }

  .empty {
    display: flex;
    justify-content: center;
    align-items: center;
    height: 100%;
    width: 100%;
    background: var(--el-bg-color);
  }

  .noLoading {
    display: flex;
    justify-content: center;
    align-items: center;
    padding: 16px 0 22px;
    font-size: 12px;
    color: var(--secondary-text-color);
  }
}

:deep(.email-row) {
  --row-bg: var(--email-read-background);
  display: flex;
  padding: 0;
  justify-content: space-between;
  background-color: var(--row-bg);
  box-shadow: inset 0 -1px 0 0 var(--email-row-divider);
  cursor: pointer;
  align-items: center;
  position: relative;
  z-index: 0;
  transition: box-shadow 0.12s ease, background-color 0.12s ease;
  height: var(--email-row-height);

  @media (max-width: 1366px) {
    padding: 4px 0;
  }

  @media (pointer: coarse) {
    user-select: none;
  }

  &.is-unread {
    --row-bg: var(--email-unread-background);

    .email-sender .name,
    .subject-text,
    .email-time {
      font-weight: 700;
      color: var(--el-text-color-primary);
    }

    .email-sender .phone-time {
      font-weight: 600;
      color: var(--el-text-color-primary);
    }
  }

  .checkbox,
  .all-email-checkbox {
    display: flex;
    padding-left: 14px;
    padding-right: 6px;
    align-items: center;
    justify-content: center;
    align-self: center;
    height: auto;
    opacity: 0.45;
    transition: opacity 0.12s ease;

    .el-checkbox__inner {
      background-color: transparent;
      border-color: var(--email-row-icon-color);
    }

    &.is-checked {
      opacity: 1;

      .el-checkbox__inner {
        background-color: var(--el-color-primary);
        border-color: var(--el-color-primary);
      }
    }
  }

  .star-spacer {
    width: 8px;
    flex-shrink: 0;
  }

  .pc-star {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    margin-right: 10px;
    border-radius: 50%;
    color: var(--email-row-icon-color);
    opacity: 0.4;
    cursor: pointer;
    flex-shrink: 0;
    transition: opacity 0.12s ease, background-color 0.12s ease, color 0.12s ease;

    &:hover {
      opacity: 1;
      background: var(--email-row-action-hover);
    }

    &.is-starred {
      opacity: 1;
    }

    @media (max-width: 1366px) {
      display: none;
    }
  }

  .star-filled {
    color: #f4b400;
  }

  .title {
    flex: 1;
    min-width: 0;
    display: grid;
    grid-template-columns: 188px minmax(0, 1fr);
    align-items: center;
    column-gap: 12px;

    @media (max-width: 1366px) {
      padding-left: 4px;
      padding-right: 14px;
      grid-template-columns: minmax(0, 1fr);
      gap: 3px;
    }

    .email-sender {
      color: var(--el-text-color-primary);
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      align-items: center;

      &.has-status {
        gap: 6px;
      }

      .email-status {
        display: flex;
        align-items: center;
        gap: 4px;
      }

      .name {
        display: flex;
        align-items: center;
        gap: 5px;
        min-width: 0;
        font-size: 13.5px;
        line-height: 20px;

        .name-inner {
          display: inline-flex;
          align-items: center;
          min-width: 0;
          overflow: hidden;
          white-space: nowrap;
          text-overflow: ellipsis;

          > span {
            overflow: hidden;
            white-space: nowrap;
            text-overflow: ellipsis;
          }
        }

        .mobile-star-badge {
          display: inline-flex;
          align-items: center;
          flex-shrink: 0;
          @media (min-width: 1367px) {
            display: none;
          }
        }

        .thread-count {
          display: inline-flex;
          align-items: center;
          color: var(--email-scroll-content-color);
          font-size: 12px;
          font-weight: 400;
          flex-shrink: 0;
          font-variant-numeric: tabular-nums;
        }

        // 代收来源徽章：合并收件箱里区分 QQ / Gmail 等来源
        .source-chip {
          display: inline-flex;
          align-items: center;
          flex-shrink: 0;
          padding: 0 5px;
          height: 15px;
          border-radius: 4px;
          font-size: 10px;
          font-weight: 600;
          line-height: 1;
          letter-spacing: 0.02em;
          color: var(--chip-color, var(--el-color-primary));
          background: color-mix(in srgb, var(--chip-color, var(--el-color-primary)) 14%, transparent);
          border: 1px solid color-mix(in srgb, var(--chip-color, var(--el-color-primary)) 28%, transparent);
        }

        .name-skeleton {
          width: 128px;
          height: 13px;
          @media (max-width: 767px) {
            width: 112px;
          }
        }
      }

      .phone-time {
        font-weight: 400;
        font-size: 12px;
        color: var(--email-scroll-content-color);
        white-space: nowrap;
        margin-left: 8px;
        font-variant-numeric: tabular-nums;
        @media (min-width: 1367px) {
          display: none;
        }
      }
    }

    .email-body-col {
      min-width: 0;
    }

    .email-text-skeleton {
      .text-skeleton-one {
        width: 72%;
        height: 13px;
        @media (max-width: 1366px) {
          width: 52%;
        }
        @media (max-width: 767px) {
          width: 74%;
        }
      }

      .text-skeleton-two {
        width: min(280px, 100%);
        height: 12px;
        margin-top: 5px;
        @media (min-width: 1367px) {
          display: none;
        }
        @media (max-width: 1366px) {
          width: 100%;
        }
      }
    }

    .email-text {
      display: flex;
      align-items: center;
      min-width: 0;
      gap: 6px;
      line-height: 20px;

      @media (max-width: 1366px) {
        flex-direction: column;
        align-items: stretch;
        gap: 2px;
        line-height: 18px;
      }

      .inline-badges {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        flex-shrink: 0;
        max-width: 36%;
        overflow: hidden;

        @media (max-width: 1366px) {
          max-width: 100%;
          flex-wrap: nowrap;
        }
      }

      .folder-chip,
      .label-chip {
        display: inline-flex;
        align-items: center;
        gap: 3px;
        max-width: 108px;
        height: 18px;
        padding: 0 5px;
        border-radius: 3px;
        font-size: 11px;
        font-weight: 500;
        line-height: 18px;
        flex-shrink: 0;
        white-space: nowrap;
        overflow: hidden;

        .chip-text {
          overflow: hidden;
          text-overflow: ellipsis;
        }
      }

      .label-chip {
        background: color-mix(in srgb, var(--chip-color, var(--el-color-primary)) 16%, transparent);
        color: color-mix(in srgb, var(--chip-color, var(--el-color-primary)) 82%, var(--el-text-color-primary));
      }

      .folder-chip {
        background: color-mix(in srgb, var(--el-color-warning) 16%, transparent);
        color: color-mix(in srgb, var(--el-color-warning) 80%, var(--el-text-color-primary));
      }

      .label-more {
        font-size: 11px;
        color: var(--email-scroll-content-color);
        flex-shrink: 0;
      }

      .code-tag {
        flex: 0 0 auto;
        max-width: 150px;
        height: 18px;
        padding: 0 6px;
        border-radius: 3px;
        background: var(--code-tag-bg);
        border: 1px solid var(--code-tag-border);
        color: var(--code-tag-color);
        font-size: 11px;
        font-weight: 600;
        line-height: 16px;
        overflow: hidden;
        white-space: nowrap;
        text-overflow: ellipsis;
        cursor: pointer;
        transition: filter 0.14s ease;

        &:hover {
          filter: brightness(0.95);
        }
      }

      .ai-risk-tag {
        flex-shrink: 0;
        height: 18px;
        line-height: 18px;
        padding: 0 5px;
        border-radius: 3px;
        font-size: 10.5px;
        font-weight: 600;
        background: color-mix(in srgb, var(--el-color-danger) 14%, transparent);
        color: var(--el-color-danger);

        &.caution {
          background: color-mix(in srgb, var(--el-color-warning) 16%, transparent);
          color: var(--el-color-warning);
        }
      }

      .subject-snippet {
        flex: 1 1 0;
        min-width: 0;
        overflow: hidden;
        white-space: nowrap;
        text-overflow: ellipsis;
        font-size: 13.5px;
        color: var(--email-scroll-content-color);

        @media (max-width: 1366px) {
          flex: 0 0 auto;
          display: flex;
          flex-direction: column;
          white-space: normal;
          gap: 1px;
        }
      }

      .subject-text {
        color: var(--el-text-color-primary);
        font-weight: 400;

        @media (max-width: 1366px) {
          display: block;
          overflow: hidden;
          white-space: nowrap;
          text-overflow: ellipsis;
        }
      }

      .snippet-wrap {
        font-weight: 400;
        color: var(--email-scroll-content-color);

        @media (max-width: 1366px) {
          display: block;
          overflow: hidden;
          white-space: nowrap;
          text-overflow: ellipsis;
          font-size: 12.5px;
        }
      }

      .snippet-sep {
        color: var(--email-scroll-content-color);

        @media (max-width: 1366px) {
          display: none;
        }
      }

      .ai-sparkle-icon {
        display: inline-block;
        vertical-align: -1.5px;
        margin-right: 3px;
        color: var(--el-color-primary);
      }

      .email-content {
        font-size: 13px;
        color: var(--email-scroll-content-color);
      }
    }

    .user-info {
      display: flex;
      flex-wrap: wrap;
      column-gap: 14px;
      row-gap: 1px;
      margin-top: 2px;
      font-size: 11.5px;
      color: var(--secondary-text-color);
      @media (max-width: 1366px) {
        flex-direction: column;
      }

      .user,
      .account {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        overflow: hidden;
        white-space: nowrap;
        text-overflow: ellipsis;
        max-width: 280px;
        min-width: 0;

        > span {
          overflow: hidden;
          white-space: nowrap;
          text-overflow: ellipsis;
        }
      }
    }
  }

  .email-right {
    position: relative;
    text-align: right;
    font-size: 12px;
    color: var(--email-scroll-content-color);
    white-space: nowrap;
    display: flex;
    padding-left: 14px;
    align-items: center;
    justify-content: flex-end;
    min-width: 76px;
    flex-shrink: 0;
    font-variant-numeric: tabular-nums;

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
      margin-right: 6px;
    }

    @media (max-width: 1366px) {
      display: none;
    }
  }

  .row-quick-actions {
    position: absolute;
    right: 8px;
    top: 50%;
    transform: translateY(-50%);
    display: inline-flex;
    align-items: center;
    gap: 2px;
    padding-left: 22px;
    background: linear-gradient(to right, transparent 0%, var(--row-bg) 20px, var(--row-bg) 100%);
    opacity: 0;
    pointer-events: none;
    transition: opacity 0.12s ease;
    z-index: 3;
  }

  .quick-btn {
    width: 30px;
    height: 30px;
    border-radius: 50%;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--email-row-icon-color);
    background: transparent;
    border: none;
    cursor: pointer;
    transition: background-color 0.12s ease, color 0.12s ease;

    &:hover {
      color: var(--el-text-color-primary);
      background: var(--email-row-action-hover);
    }

    &.quick-btn-danger:hover {
      color: #ef4444;
      background: rgba(239, 68, 68, 0.1);
    }
  }

  .email-right-skeleton {
    @media (max-width: 1366px) {
      display: none;
    }
  }

  @media (hover: hover) {
    &:hover {
      z-index: 2;
      box-shadow: var(--email-row-hover-shadow);

      .checkbox,
      .all-email-checkbox {
        opacity: 0.92;
      }

      .pc-star {
        opacity: 0.88;
      }

      .row-quick-actions {
        opacity: 1;
        pointer-events: auto;
      }

      &:has(.row-quick-actions .quick-btn) .email-time,
      &:has(.row-quick-actions .quick-btn) .thread-unread {
        opacity: 0;
      }
    }
  }

  &.right-checked,
  &.right-checked:hover {
    --row-bg: var(--email-right-click-background);
  }

  &[data-checked="true"],
  &[data-checked="true"]:hover,
  &.right-checked[data-checked="true"],
  &.right-checked[data-checked="true"]:hover {
    --row-bg: var(--email-checked-background);

    .checkbox,
    .all-email-checkbox {
      opacity: 1;
    }
  }
}

.email-time {
  padding-right: v-bind(timePaddingRight);
  transition: opacity 0.12s ease;
}

.del-status {
  color: var(--el-color-info);
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.right-dropdown-item {
  display: flex;
  align-items: center;
  gap: 9px;
  font-size: 13.5px;

  &.danger-item {
    color: #ef4444;
  }
}

.unread {
  height: 7px;
  width: 7px;
  background: var(--el-color-primary);
  margin-right: 5px;
  border-radius: 50%;
  display: inline-block;
  flex-shrink: 0;
}

ul {
  list-style: none;
  padding: 0;
  margin: 0;
}
</style>


