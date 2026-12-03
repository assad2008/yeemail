<template>
  <div>
  <div class="send" v-show="show">
    <div class="write-box">
      <div class="title">
        <div class="title-left">
          <span class="title-badge">
            <Icon icon="hugeicons:quill-write-01" width="18" height="18"/>
          </span>
          <span class="sender">{{ $t('sender') }}</span>
          <span class="sender-name">{{ form.name }}</span>
          <span class="send-email">&lt;{{ form.sendEmail }}&gt;</span>
          <span class="forward-inline-hint" v-if="forwardHint" :title="forwardHint">
            <Icon icon="mdi:email-sync-outline" width="12" height="12" />
            <span class="hint-text">{{ forwardHint }}</span>
          </span>
        </div>
        <button type="button" class="close-btn" @click="close" :aria-label="$t('cancel')">
          <Icon icon="material-symbols-light:close-rounded" width="20" height="20"/>
        </button>
      </div>
      <div class="container">
        <div class="address-fields">
          <el-input-tag  @add-tag="addTagChange" tag-type="primary" @input="value => updateSuggest('receive', value)" size="large" v-model="form.receiveEmail" >
            <template #prefix>
              <div class="item-title" >{{ $t('recipient') }}</div>
              <el-select
                  ref="mySelect"
                  class="write-select"
                  popper-class="write-select"
                  :show-arrow="false"
                  :no-match-text="' '"
                  :no-data-text="' '"
                  @visible-change="status => suggestStatusChange('receive', status)"
                  @change="value => suggestChange('receive', value)"
              >
                <el-option
                    v-for="item in selectRecipientList"
                    :key="item"
                    :label="item"
                    :value="item"
                    style="color: #999896;"
                />
              </el-select>
            </template>
            <template #suffix>
              <div class="address-actions">
                <button type="button" class="address-toggle" v-if="form.manyType !== 'divide' && !showCc" @click.stop="openCc">CC</button>
                <button type="button" class="address-toggle" v-if="form.manyType !== 'divide' && !showBcc" @click.stop="openBcc">BCC</button>
                <el-tooltip :content="t('recentContacts')" placement="top" :show-after="400">
                  <button type="button" class="contact-btn" @click.stop="openContacts('receive')">
                    <Icon icon="fa7-solid:user-plus" width="16" height="16" class="add-contact" />
                  </button>
                </el-tooltip>
              </div>
            </template>
          </el-input-tag>
          <el-input-tag v-if="form.manyType !== 'divide' && showCc" ref="ccInputRef" tag-type="primary" size="large" v-model="form.ccEmail" @input="value => updateSuggest('cc', value)" @add-tag="addCcTag">
            <template #prefix>
              <div class="item-title">{{ $t('cc') }}</div>
              <el-select
                  ref="ccSelectRef"
                  class="write-select"
                  popper-class="write-select"
                  :show-arrow="false"
                  :no-match-text="' '"
                  :no-data-text="' '"
                  @visible-change="status => suggestStatusChange('cc', status)"
                  @change="value => suggestChange('cc', value)"
              >
                <el-option
                    v-for="item in ccSuggestList"
                    :key="item"
                    :label="item"
                    :value="item"
                    style="color: #999896;"
                />
              </el-select>
            </template>
            <template #suffix>
              <div class="address-actions">
                <el-tooltip :content="t('recentContacts')" placement="top" :show-after="400">
                  <button type="button" class="contact-btn" @click.stop="openContacts('cc')">
                    <Icon icon="fa7-solid:user-plus" width="16" height="16" class="add-contact" />
                  </button>
                </el-tooltip>
              </div>
            </template>
          </el-input-tag>
          <el-input-tag v-if="form.manyType !== 'divide' && showBcc" ref="bccInputRef" tag-type="primary" size="large" v-model="form.bccEmail" @input="value => updateSuggest('bcc', value)" @add-tag="addBccTag">
            <template #prefix>
              <div class="item-title">{{ $t('bcc') }}</div>
              <el-select
                  ref="bccSelectRef"
                  class="write-select"
                  popper-class="write-select"
                  :show-arrow="false"
                  :no-match-text="' '"
                  :no-data-text="' '"
                  @visible-change="status => suggestStatusChange('bcc', status)"
                  @change="value => suggestChange('bcc', value)"
              >
                <el-option
                    v-for="item in bccSuggestList"
                    :key="item"
                    :label="item"
                    :value="item"
                    style="color: #999896;"
                />
              </el-select>
            </template>
            <template #suffix>
              <div class="address-actions">
                <el-tooltip :content="t('recentContacts')" placement="top" :show-after="400">
                  <button type="button" class="contact-btn" @click.stop="openContacts('bcc')">
                    <Icon icon="fa7-solid:user-plus" width="16" height="16" class="add-contact" />
                  </button>
                </el-tooltip>
              </div>
            </template>
          </el-input-tag>
        </div>
        <el-input v-model="form.subject" :placeholder="t('subject')" size="large" class="subject-input" @focus="hideEmptyCcBcc" />
        <tinyEditor :def-value="defValue" ref="editor" @change="change" @focus="focusChange" />
        <AiComposePopover
            :visible="aiComposeOpen"
            :source="aiComposeSource"
            :selection="aiComposeSelection"
            @close="aiComposeOpen = false"
            @apply="applyAiText"
        />
        <AiPreSendCheck
            :visible="aiCheckOpen"
            :subject="aiCheckSubject"
            :content="aiCheckContent"
            :attachments="aiCheckAttachments"
            :recipients="aiCheckRecipients"
            @close="aiCheckOpen = false"
        />
        <div class="button-item">
          <div class="footer-tools">
            <el-tooltip :content="$t('addAttachment')" placement="top" :show-after="350">
              <button type="button" class="tool-icon-btn" @click="chooseFile" :aria-label="$t('addAttachment')">
                <Icon icon="iconamoon:attachment-fill" width="20" height="20"/>
              </button>
            </el-tooltip>
            <el-tooltip :content="$t('clearContent')" placement="top" :show-after="350">
              <button type="button" class="tool-icon-btn" @click="clearContent" :aria-label="$t('clearContent')">
                <Icon icon="icon-park-outline:clear-format" width="19" height="19"/>
              </button>
            </el-tooltip>
            <el-tooltip :content="$t('aiComposeTitle')" placement="top" :show-after="350">
              <button type="button" class="tool-icon-btn" @click="openAiCompose" :aria-label="$t('aiComposeTitle')">
                <Icon icon="mdi:creation" width="19" height="19"/>
              </button>
            </el-tooltip>
            <el-tooltip :content="$t('aiPreSendCheck')" placement="top" :show-after="350">
              <button type="button" class="tool-icon-btn" @click="openAiCheck" :aria-label="$t('aiPreSendCheck')">
                <Icon icon="mdi:shield-check-outline" width="19" height="19"/>
              </button>
            </el-tooltip>
          </div>
          <div class="att-list">
            <div class="att-item" v-for="(item,index) in form.attachments" :key="index">
              <Icon v-bind="getIconByName(item.filename)"/>
              <span class="att-filename" :title="item.filename">{{ item.filename }}</span>
              <span class="att-size">{{ formatBytes(item.size) }}</span>
              <button type="button" class="att-del-btn" @click="delAtt(index)">
                <Icon icon="material-symbols-light:close-rounded" width="16" height="16"/>
              </button>
            </div>
          </div>
          <div class="send-action">
            <el-tooltip :content="$t('sendShortcut')" placement="top" :show-after="500">
              <el-dropdown split-button type="primary" trigger="click" @click="sendEmail" @command="selectSendMode">
                {{ sendButtonLabel }}
                <template #dropdown>
                  <el-dropdown-menu>
                    <el-dropdown-item command="together">
                      {{ togetherSendLabel }}
                    </el-dropdown-item>
                    <el-dropdown-item command="divide">
                      {{ separateSendLabel }}
                    </el-dropdown-item>
                    <el-dropdown-item command="schedule">
                      {{ $t('scheduleSend') }}
                    </el-dropdown-item>
                  </el-dropdown-menu>
                </template>
              </el-dropdown>
            </el-tooltip>
          </div>
        </div>
      </div>
    </div>
    <el-dialog v-model="scheduleShow" :title="t('scheduleSendTitle')" width="360">
      <el-date-picker v-model="scheduleTime" type="datetime" :placeholder="t('scheduleTime')" style="width: 100%" />
      <template #footer>
        <el-button @click="scheduleShow = false">{{ t('cancel') }}</el-button>
        <el-button type="primary" :loading="scheduleLoading" @click="scheduleSend">{{ t('confirm') }}</el-button>
      </template>
    </el-dialog>
    <el-dialog top="10vh" v-model="showContacts" @closed="clearSelectContact" :title="t('recentContacts')">
      <el-table class="contacts-table" ref="contactsTabRef" row-key="email" :data="contacts" style="height: 445px" @row-click="toggleContactRow">
        <el-table-column type="selection" width="32" />
        <el-table-column property="email" :label="t('emailAccount')" >
          <template #default="props">
            <div class="email-row">{{ props.row.email }}</div>
          </template>
        </el-table-column>
        <el-table-column width="55" label="" >
          <template #default>
            <div style="display: flex;">
              <Icon icon="mage:user" style="color: var(--el-text-color-primary)" width="22" height="22" color="#606266" />
            </div>
          </template>
        </el-table-column>
      </el-table>
      <div class="contacts-bottom">
        <el-button type="default" @click="deleteContact">{{t('clear')}}</el-button>
        <el-button type="primary" @click="chooseContact">{{t('selectContacts')}}</el-button>
      </div>
    </el-dialog>
  </div>

    <div class="undo-send-bar" v-if="pendingSend">
      <span class="undo-text">{{ $t('sendCountdown', { seconds: pendingSeconds }) }}</span>
      <button type="button" class="undo-btn" @click="undoPendingSend">{{ $t('undoSend') }}</button>
    </div>
  </div>
</template>
<script setup>
import tinyEditor from '@/components/tiny-editor/index.vue'
import {h, nextTick, onMounted, onUnmounted, reactive, ref, toRaw, computed} from "vue";
import {Icon} from "@iconify/vue";
import {useUserStore} from "@/store/user.js";
import {contactDelete, contactImport, contactList, contactRecord} from "@/request/contact.js";
import {draftDelete, draftSave} from "@/request/draft.js";
import {outboxSchedule} from "@/request/outbox.js";
import {getUndoSeconds, enqueueSend, cancelSend, isSendScheduled, scheduleSend as scheduleQueuedSend} from "@/utils/send-queue.js";
import {prepareDraftAttachments} from "@/utils/draft.js";
import {isEmail} from "@/utils/verify-utils.js";
import {useAccountStore} from "@/store/account.js";
import {AccountKindEnum} from "@/enums/account-enum.js";
import {useEmailStore} from "@/store/email.js";
import {useForwardSourceStore} from "@/store/forward-source.js";
import {fileToBase64, formatBytes} from "@/utils/file-utils.js";
import {getIconByName} from "@/utils/icon-utils.js";
import sendPercent from "@/components/send-percent/index.vue"
import {toOssDomain} from "@/utils/convert.js";
import {formatDetailDate} from "@/utils/day.js";
import {useSettingStore} from "@/store/setting.js";
import {userDraftStore} from "@/store/draft.js";
import {useWriterStore} from "@/store/writer.js";
import db from "@/db/db.js";
import {useI18n} from "vue-i18n";
import router from "@/router/index.js";
import {ElMessage, ElMessageBox} from "element-plus";
import AiComposePopover from "@/components/ai/AiComposePopover.vue";
import AiPreSendCheck from "@/components/ai/AiPreSendCheck.vue";
import {useAiStore} from "@/store/ai.js";

defineExpose({
  open,
  openReply,
  openForward,
  openDraft
})

const {t} = useI18n()
const writerStore = useWriterStore();
const draftStore = userDraftStore()
const settingStore = useSettingStore()
const emailStore = useEmailStore();
const accountStore = useAccountStore()
const forwardSourceStore = useForwardSourceStore()
const forwardHint = ref('')
const editor = ref({})
const aiComposeOpen = ref(false)
const aiComposeSource = ref('')
const aiComposeSelection = ref('')
const aiCheckOpen = ref(false)
const aiCheckSubject = ref('')
const aiCheckContent = ref('')
const aiCheckAttachments = ref([])
const aiCheckRecipients = ref([])
const aiStore = useAiStore()
const userStore = useUserStore();
const show = ref(false);
const percent = ref(0)
const scheduleShow = ref(false)
const scheduleTime = ref(null)
const scheduleLoading = ref(false)
let percentMessage = null
let sending = false
const pendingSend = ref(null)
const pendingSeconds = ref(0)
let pendingTimer = null
const defValue = ref('')
const contactsTabRef = ref({})
const serverContacts = ref([])
const showContacts = ref(false)
const contactTarget = ref('receive')
const showCc = ref(false)
const showBcc = ref(false)
const ccInputRef = ref()
const bccInputRef = ref()
const mySelect = ref()
const ccSelectRef = ref()
const bccSelectRef = ref()
const suggestOpen = { receive: false, cc: false, bcc: false }
const backReply = reactive({
  receiveEmail: [],
  subject: '',
  content: '',
  sendType: ''
})
const form = reactive({
  sendEmail: '',
  receiveEmail: [],
  ccEmail: [],
  bccEmail: [],
  accountId: -1,
  name: '',
  subject: '',
  content: '',
  sendType: '',
  manyType: 'together',
  text: '',
  emailId: 0,
  attachments: [],
  draftId: null,
  clientId: '',
  localDraftId: 0,
})

const selectRecipientList = ref([])
const ccSuggestList = ref([])
const bccSuggestList = ref([])
const suggestListMap = { receive: selectRecipientList, cc: ccSuggestList, bcc: bccSuggestList }
const suggestSelectMap = { receive: mySelect, cc: ccSelectRef, bcc: bccSelectRef }
const suggestFieldMap = { receive: 'receiveEmail', cc: 'ccEmail', bcc: 'bccEmail' }

const contacts = computed(() => {
  const map = new Map()

  for (const item of serverContacts.value) {
    const email = String(item?.email || '').trim()
    if (!email) continue
    map.set(email.toLowerCase(), {
      email,
      name: item.name || '',
      contactId: item.contactId || 0
    })
  }

  // 服务端不可用时仍保留本地历史收件人作为兜底。
  for (const value of writerStore.sendRecipientRecord) {
    const email = String(value || '').trim()
    const key = email.toLowerCase()
    if (!key || map.has(key)) continue
    map.set(key, { email, name: '', contactId: 0 })
  }

  return [...map.values()]
})

const contactEmailSet = computed(() => new Set(contacts.value.map(item => item.email.toLowerCase())))
const togetherSendLabel = computed(() => {
  if (form.sendType === 'reply') return t('reply')
  if (form.sendType === 'forward') return t('forward')
  return t('send')
})
const separateSendLabel = computed(() => {
  if (form.sendType === 'reply') return t('separateReply')
  if (form.sendType === 'forward') return t('separateForward')
  return t('separateSend')
})
const sendButtonLabel = computed(() => {
  if (form.manyType === 'divide') return separateSendLabel.value
  return togetherSendLabel.value
})

function clearCcBcc() {
  form.ccEmail = []
  form.bccEmail = []
  showCc.value = false
  showBcc.value = false
}

function selectSendMode(mode) {
  if (mode === 'schedule') {
    openSchedule()
    return
  }

  form.manyType = mode
  if (mode === 'divide') {
    clearCcBcc()
  }
}

function openSchedule() {
  hideEmptyCcBcc()

  if (form.receiveEmail.length === 0) {
    ElMessage({ message: t('emptyRecipientMsg'), type: 'error', plain: true })
    return
  }
  if (!form.subject) {
    ElMessage({ message: t('emptySubjectMsg'), type: 'error', plain: true })
    return
  }

  form.content = editor.value.getContent();
  if (!form.content) {
    ElMessage({ message: t('emptyContentMsg'), type: 'error', plain: true })
    return
  }

  scheduleTime.value = new Date(Date.now() + 5 * 60 * 1000)
  scheduleShow.value = true
}

async function scheduleSend() {
  if (scheduleLoading.value) {
    return
  }

  const when = new Date(scheduleTime.value)
  if (Number.isNaN(when.getTime()) || when.getTime() < Date.now() + 30 * 1000) {
    ElMessage({ message: t('scheduleTimeInvalid'), type: 'error', plain: true })
    return
  }

  scheduleLoading.value = true
  try {
    const attachments = await prepareDraftAttachments(toRaw(form.attachments))
    await outboxSchedule({
      accountId: form.accountId,
      name: form.name,
      sendType: form.sendType,
      emailId: form.emailId || 0,
      receiveEmail: [...form.receiveEmail],
      ccEmail: [...form.ccEmail],
      bccEmail: [...form.bccEmail],
      subject: form.subject,
      content: form.content,
      text: form.text,
      manyType: form.manyType,
      attachments,
      scheduledAt: when.toISOString()
    })

    const sentDraftId = form.draftId
    const sentLocalDraftId = form.localDraftId
    if (sentDraftId) {
      try { await draftDelete(sentDraftId) } catch (e) { console.error(e) }
    }
    if (sentLocalDraftId) {
      try {
        await db.value.draft.delete(sentLocalDraftId)
        await db.value.att.delete(sentLocalDraftId)
      } catch (e) {
        console.error(e)
      }
    }
    draftStore.refreshList++

    ElMessage({ message: t('scheduledMsg'), type: 'success', plain: true })
    scheduleShow.value = false
    show.value = false
    resetForm()
  } catch (e) {
    console.error(e)
    ElMessage({ message: e?.message || t('scheduleFailMsg'), type: 'error', plain: true })
  } finally {
    scheduleLoading.value = false
  }
}

function targetAddressKey() {
  if (contactTarget.value === 'cc') return 'ccEmail'
  if (contactTarget.value === 'bcc') return 'bccEmail'
  return 'receiveEmail'
}

function openContacts(target = 'receive') {
  contactTarget.value = target
  showContacts.value = true
  void loadContacts().then(() => {
    nextTick(() => {
      const selected = new Set(form[targetAddressKey()].map(item => String(item).toLowerCase()))
      contacts.value.forEach(item => {
        if (selected.has(item.email.toLowerCase())) {
          contactsTabRef.value.toggleRowSelection(item);
        }
      })
    })
  })
}

function deleteContact() {
  ElMessageBox.confirm(t('confirmDeletionOfContacts'), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    type: 'warning'
  }).then(async () => {
    const rows = contactsTabRef.value.getSelectionRows()
    const addresses = rows.map(item => item.email);
    const contactIds = rows.map(item => item.contactId).filter(id => id > 0);
    const key = targetAddressKey()
    form[key] = form[key].filter(item => !addresses.includes(item));
    writerStore.sendRecipientRecord = writerStore.sendRecipientRecord.filter(item => !addresses.includes(item));

    if (contactIds.length > 0) {
      try {
        await contactDelete(contactIds.join(','));
      } catch (e) {
        console.error(e);
      }
      await loadContacts();
    }
  })
}

function chooseContact() {

  const rows = contactsTabRef.value.getSelectionRows()
  const addresses = rows.map(item => item.email);
  const key = targetAddressKey()
  addresses.forEach(item => {
    if (!form[key].includes(item)) {
      form[key].push(item);
    }
  })

  form[key] = form[key].filter(item => {
    return addresses.includes(item) || !contactEmailSet.value.has(String(item).toLowerCase());
  });

  showContacts.value = false
}

async function loadContacts() {
  try {
    const list = await contactList({ size: 100 })
    serverContacts.value = Array.isArray(list) ? list : []
  } catch (e) {
    console.error(e)
  }
}

async function migrateLocalContacts() {
  const local = [...writerStore.sendRecipientRecord]
  if (local.length > 0) {
    try {
      await contactImport(local.map(email => ({ email })))
      writerStore.sendRecipientRecord = []
    } catch (e) {
      console.error(e)
    }
  }
  await loadContacts()
}

function clearSelectContact() {
  contactsTabRef.value.clearSelection();
}

function toggleContactRow(row, column) {
  if (column?.type === 'selection') return
  contactsTabRef.value.toggleRowSelection(row)
}

function toggleSuggest(target) {
  suggestSelectMap[target].value?.toggleMenu()
}

function suggestStatusChange(target, status) {
  suggestOpen[target] = status
}

function suggestChange(target, value) {
  form[suggestFieldMap[target]].push(value)
}

function updateSuggest(target, value) {
  const field = suggestFieldMap[target]
  const keyword = String(value || '').trim().toLowerCase()
  const selected = new Set(form[field].map(item => String(item).toLowerCase()))
  const list = contacts.value
      .map(item => item.email)
      .filter(email => keyword && !selected.has(email.toLowerCase()) && email.toLowerCase().startsWith(keyword))
      .slice(0, 10)
  suggestListMap[target].value = list

  if (!suggestOpen[target] && list.length > 0) {
    toggleSuggest(target)
  }

  if (suggestOpen[target] && list.length === 0) {
    toggleSuggest(target)
  }
}

function closeOpenSuggest() {
  for (const target of ['receive', 'cc', 'bcc']) {
    if (suggestOpen[target]) toggleSuggest(target)
  }
}

function addAddressTag(list, val) {
  const emails = Array.from(new Set(
      val.split(/[,，]/).map(item => item.trim()).filter(item => item)
  ));

  list.splice(list.length - 1, 1)

  let has = false
  emails.forEach(email => {
    if (isEmail(email) && !list.includes(email)) {
      list.push(email)
      has = true
    }
  })
  return has
}

function addTagChange(val) {
  if (addAddressTag(form.receiveEmail, val) && suggestOpen.receive) toggleSuggest('receive')
}

function addCcTag(val) {
  if (addAddressTag(form.ccEmail, val) && suggestOpen.cc) toggleSuggest('cc')
}

function addBccTag(val) {
  if (addAddressTag(form.bccEmail, val) && suggestOpen.bcc) toggleSuggest('bcc')
}

function openCc() {
  showCc.value = true
  nextTick(() => ccInputRef.value?.focus?.())
}

function openBcc() {
  showBcc.value = true
  nextTick(() => bccInputRef.value?.focus?.())
}

function hideEmptyCcBcc() {
  if (showCc.value && form.ccEmail.length === 0) {
    showCc.value = false
  }
  if (showBcc.value && form.bccEmail.length === 0) {
    showBcc.value = false
  }
}

function clearContent() {
  hideEmptyCcBcc()
  ElMessageBox.confirm(t('clearContentConfirm'), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    type: 'warning'
  }).then(() => {
    resetForm()
  })

}

function delAtt(index) {
  form.attachments.splice(index, 1);
}

function chooseFile() {
  hideEmptyCcBcc()
  const doc = document.createElement("input")
  doc.setAttribute("type", "file")
  doc.multiple = true;
  doc.click()
  doc.onchange = async (e) => {

    const fileList = e.target.files;

    for (const file of fileList) {

      const size = file.size
      const filename = file.name
      const contentType = file.type

      const content = await fileToBase64(file)
      form.attachments.push({content, filename, size, contentType})

    }

  }
}

async function sendEmail() {
  hideEmptyCcBcc()

  if (form.receiveEmail.length === 0) {
    ElMessage({
      message: t('emptyRecipientMsg'),
      type: 'error',
      plain: true,
    })
    return
  }

  if (!form.subject) {
    ElMessage({
      message: t('emptySubjectMsg'),
      type: 'error',
      plain: true,
    })
    return
  }

  form.content = editor.value.getContent();

  if (!form.content) {
    ElMessage({
      message: t('emptyContentMsg'),
      type: 'error',
      plain: true,
    })
    return
  }

  if (sending) {
    ElMessage({
      message: t('sendingErrorMsg'),
      type: 'error',
      plain: true,
    })
    return
  }

  sending = true
  try {
    // 先入队再倒计时：撤销窗口内不发信，关掉页面后由 send-queue 补发。
    const record = await enqueueSend(form)
    const undoSeconds = getUndoSeconds()
    if (undoSeconds > 0) {
      pendingSend.value = record
      pendingSeconds.value = Math.max(1, Math.round((Number(record.dueAt) - Date.now()) / 1000))
      startPendingTimer()
    }

    scheduleQueuedSend(record, {
      onSent: () => clearPending(record),
      onError: () => {
        clearPending(record)
        restoreFromRecord(record)
      }
    })

    show.value = false
    resetForm()
  } finally {
    sending = false
  }
}

function startPendingTimer() {
  clearPendingTimer()
  pendingTimer = setInterval(() => {
    pendingSeconds.value -= 1
    if (pendingSeconds.value <= 0) {
      clearPendingTimer()
      pendingSend.value = null
    }
  }, 1000)
}

function clearPendingTimer() {
  if (pendingTimer) {
    clearInterval(pendingTimer)
    pendingTimer = null
  }
}

function clearPending(record) {
  if (pendingSend.value && pendingSend.value.id === record.id) {
    clearPendingTimer()
    pendingSend.value = null
  }
}

async function undoPendingSend() {
  const record = pendingSend.value
  if (!record) return
  if (!isSendScheduled(record)) {
    clearPending(record)
    return
  }
  clearPendingTimer()
  pendingSend.value = null
  await cancelSend(record)
  restoreFromRecord(record)
  ElMessage({ message: t('undoSendCanceled'), type: 'success', plain: true })
}

// 撤销或发送失败时，把快照写回写信窗口，避免用户重新输入。
function restoreFromRecord(record) {
  form.sendEmail = record.sendEmail
  form.receiveEmail = [...(record.receiveEmail || [])]
  form.ccEmail = [...(record.ccEmail || [])]
  form.bccEmail = [...(record.bccEmail || [])]
  form.accountId = record.accountId
  form.name = record.name
  form.subject = record.subject || ''
  form.content = record.content || ''
  form.text = record.text || ''
  form.sendType = record.sendType || ''
  form.manyType = record.manyType || 'together'
  form.emailId = record.emailId || 0
  form.attachments = (record.attachments || []).map(item => ({ ...item }))
  form.draftId = record.draftId || null
  form.localDraftId = record.localDraftId || 0
  showCc.value = form.ccEmail.length > 0
  showBcc.value = form.bccEmail.length > 0
  defValue.value = ''
  show.value = true
  nextTick(() => {
    defValue.value = form.content
    editor.value?.setContent?.(form.content)
    editor.value?.focus?.()
  })
}

function addRecipientRecord() {
  const seen = new Set()
  const addresses = []
  for (const email of [...form.receiveEmail, ...form.ccEmail, ...form.bccEmail]) {
    const key = String(email).trim().toLowerCase()
    if (!key || seen.has(key)) continue
    seen.add(key)
    addresses.push(email)
  }

  writerStore.sendRecipientRecord = writerStore.sendRecipientRecord.filter(
      email => !seen.has(String(email).trim().toLowerCase())
  );

  writerStore.sendRecipientRecord.unshift(...addresses);
  writerStore.sendRecipientRecord = writerStore.sendRecipientRecord.slice(0, 500);

  if (addresses.length > 0) {
    void contactRecord(addresses).then(() => loadContacts()).catch(e => console.error(e))
  }
}

function resetForm() {
  form.receiveEmail = []
  form.ccEmail = []
  form.bccEmail = []
  showCc.value = false
  showBcc.value = false
  form.subject = ''
  form.content = ''
  form.manyType = 'together'
  form.attachments = []
  form.sendType = ''
  form.emailId = 0
  form.draftId = null
  form.clientId = ''
  form.localDraftId = 0
  backReply.content = ''
  backReply.subject = ''
  backReply.receiveEmail = []
  backReply.sendType = ''
  forwardHint.value = ''
  editor.value.clearEditor()
}

function change(content, text) {
  form.content = content;
  form.text = text
}

function focusChange() {
  closeOpenSuggest()
  hideEmptyCcBcc()
}

function openForward(email) {
  resetForm();

  email.subject = email.subject || ''

  form.subject = email.subject
  form.sendType = 'forward'

  defValue.value = ''

  setTimeout(() => {
    defValue.value = `
      ${signatureHtml()}
      ${signatureHtml() ? '<br>' : ''}
      ${formatImage(email.content) || `<pre style="font-family: inherit;word-break: break-word;white-space: pre-wrap;margin: 0">${email.text}</pre>`}
    `
    open()

    nextTick(() => {
      backReply.content = editor.value.getContent()
      backReply.subject = form.subject
      backReply.receiveEmail = form.receiveEmail
      backReply.sendType = form.sendType
    })

  });
}

function escapeText(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\n/g, '<br>')
}

// 写信副驾驶：优先处理选中文本，没有选中就用整篇正文。
function openAiCompose() {
  const selection = editor.value?.getSelectionText?.() || ''
  const full = editor.value?.getPlainText?.() || ''
  const source = (selection || full).trim()
  if (!source) {
    ElMessage({ message: t('aiComposeEmpty'), type: 'warning', plain: true })
    return
  }
  aiComposeSelection.value = selection
  aiComposeSource.value = source
  aiComposeOpen.value = true
}

function applyAiText({ text, replace }) {
  editor.value?.applyText?.(text, { replace })
  aiComposeOpen.value = false
  form.content = editor.value?.getContent?.() || form.content
  form.text = editor.value?.getPlainText?.() || form.text
}

function openAiCheck() {
  const content = editor.value?.getPlainText?.() || form.text || ''
  if (!content.trim()) {
    ElMessage({ message: t('aiComposeEmpty'), type: 'warning', plain: true })
    return
  }
  aiCheckSubject.value = form.subject || ''
  aiCheckContent.value = content
  aiCheckAttachments.value = [...(form.attachments || [])]
  aiCheckRecipients.value = [...form.receiveEmail, ...form.ccEmail, ...form.bccEmail]
  aiCheckOpen.value = true
}

function openReply(email, prefillText = '') {

  resetForm();

  email.subject = email.subject || ''

  // 代收邮件的回复身份：绝不使用代收通道地址，切回 replyAccountId 或用户主账号。
  const replyOverride = resolveForwardReplyOptions(email)

  // 代收邮件优先回复真实发件人（Reply-To），其次才是邮件头里的发件地址。
  const replyTarget = String(email.replyTo || email.sendEmail || '').trim()
  if (replyTarget) {
    form.receiveEmail.push(replyTarget)
  }
  form.subject = (
      email.subject.startsWith('Re:') ||
      email.subject.startsWith('Re：') ||
      email.subject.startsWith('回复：') ||
      email.subject.startsWith('回复:')) ? email.subject : 'Re: ' + email.subject
  form.sendType = 'reply'
  form.emailId = email.emailId

  defValue.value = ''

  setTimeout(() => {
    const prefillHtml = prefillText ? `<div>${escapeText(prefillText)}</div><div><br></div>` : ''
    defValue.value = `${prefillHtml}${signatureHtml()}
    <div></div>
    <div>
    <br>
        ${formatDetailDate(email.createTime)} ${email.name} &lt${email.sendEmail}&gt ${t('wrote')}:
    </div>
    <blockquote class="mceNonEditable" style="margin: 0 0 0 0.8ex;border-left: 1px solid rgb(204,204,204);padding-left: 1ex;">
      <articl>
          ${formatImage(email.content) || `<pre style="font-family: inherit;word-break: break-word;white-space: pre-wrap;margin: 0">${email.text}</pre>`}
      </article>
    </blockquote>`
    open(replyOverride)

    nextTick(() => {
      backReply.content = editor.value.getContent()
      backReply.subject = form.subject
      backReply.receiveEmail = form.receiveEmail
      backReply.sendType = form.sendType
    })
  })

}

function formatImage(content) {
  content = content || '';
  const domain = settingStore.settings.r2Domain;
  return content.replace(/{{domain}}/g, toOssDomain(domain) + '/');
}

function signatureHtml() {
  const accountSignature = String(accountStore.currentAccount?.signature || '').trim()
  const userSignature = String(userStore.user?.signature || '').trim()
  const raw = accountSignature || userSignature
  if (!raw) {
    return ''
  }
  return `<div class="mail-signature" style="margin-top:16px">${raw}</div>`
}

// 代收邮件不能从 in-xxx 通道地址发信：返回要切换到的发件账号，并带上温和提示文案。
function resolveForwardReplyOptions(email) {
  const source = forwardSourceStore.sourceOf(email?.accountId)
  if (!source) {
    return null
  }

  const mainAccountId = Number(userStore.user?.account?.accountId || 0)
  const accountId = Number(source.replyAccountId || 0) || mainAccountId
  if (!accountId) {
    return null
  }

  const accountRow = accountStore.accounts.find(item => Number(item.accountId) === accountId) || null
  const accountEmail = accountRow?.email
    || (accountId === mainAccountId ? (userStore.user?.email || '') : '')
  const accountName = accountRow?.name
    || (accountId === mainAccountId ? (userStore.user?.name || '') : '')

  return {
    accountId,
    accountEmail,
    accountName,
    hint: t('replyAsHint', {
      source: source.sourceEmail || source.receiveEmail,
      send: accountEmail
    })
  }
}

function open(override = null) {
  if (override?.accountId) {
    // 代收邮件回复：发件身份已经指定，绝不能再回退到当前选中的代收通道地址。
    form.accountId = override.accountId
    form.sendEmail = override.accountEmail || userStore.user.email
    form.name = override.accountName || userStore.user.name
  } else if (!accountStore.currentAccount.email || accountStore.currentAccount.kind === AccountKindEnum.FORWARD) {
    form.sendEmail = userStore.user.email;
    form.accountId = userStore.user.account.accountId;
    form.name = userStore.user.name;
  } else {
    form.sendEmail = accountStore.currentAccount.email;
    form.accountId = accountStore.currentAccount.accountId;
    form.name = accountStore.currentAccount.name;
  }

  forwardHint.value = override?.hint || ''

  // 新写邮件（非回复/转发）插入签名；用户可以在正文里直接改。
  const signature = signatureHtml()
  if (signature && !form.sendType && !form.content) {
    form.content = signature
    defValue.value = ''
    nextTick(() => {
      defValue.value = signature
      editor.value?.setContent?.(signature)
    })
  }

  show.value = true;
  editor.value.focus()
}

function openDraft(draft) {
  Object.assign(form, {...draft, manyType: draft.manyType || 'together'})
  form.draftId = draft.__local ? null : (draft.draftId || null)
  form.clientId = draft.clientId || ''
  form.localDraftId = draft.__local ? (draft.localId || draft.draftId) : 0
  form.emailId = draft.replyEmailId || draft.emailId || 0
  form.attachments = draft.attachments || []
  form.ccEmail = draft.ccEmail || []
  form.bccEmail = draft.bccEmail || []
  if (form.manyType === 'divide') {
    clearCcBcc()
  }
  showCc.value = form.ccEmail.length > 0
  showBcc.value = form.bccEmail.length > 0
  defValue.value = ''
  setTimeout(() => defValue.value = form.content)
  show.value = true;
  editor.value.focus()
}

const handleKeyDown = (event) => {
  if (!show.value) return
  if (event.key === 'Escape') {
    if (showContacts.value || document.querySelector('.el-message-box')) return
    close()
    return
  }
  if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
    event.preventDefault()
    sendEmail()
  }
};

onMounted(() => {
  window.addEventListener('keydown', handleKeyDown);
  void migrateLocalContacts()
  // 提前拿一次 AI 可用性，避免用户点了按钮才报 403。
  void aiStore.load([])
});

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeyDown);
});

function hasDraftContent() {
  return Boolean(form.content
      || form.subject
      || form.receiveEmail.length > 0
      || form.ccEmail.length > 0
      || form.bccEmail.length > 0
      || form.attachments.length > 0)
}

async function persistDraft() {
  if (!form.clientId) {
    form.clientId = typeof crypto !== 'undefined' && crypto.randomUUID
        ? `web-${crypto.randomUUID()}`
        : `web-${Date.now()}-${Math.random().toString(16).slice(2)}`
  }

  const attachments = await prepareDraftAttachments(toRaw(form.attachments))
  const saved = await draftSave({
    draftId: form.draftId || 0,
    clientId: form.clientId,
    accountId: form.accountId,
    receiveEmail: [...form.receiveEmail],
    ccEmail: [...form.ccEmail],
    bccEmail: [...form.bccEmail],
    subject: form.subject,
    content: form.content,
    text: form.text,
    manyType: form.manyType,
    sendType: form.sendType,
    replyEmailId: form.emailId || 0,
    attachments
  })

  // 本地草稿已成功落到服务端，删掉 IndexedDB 里的旧副本。
  if (form.localDraftId) {
    try {
      await db.value.draft.delete(form.localDraftId)
      await db.value.att.delete(form.localDraftId)
    } catch (e) {
      console.error(e)
    }
    form.localDraftId = 0
  }

  form.draftId = saved.draftId
  form.clientId = saved.clientId
  form.attachments = saved.attachments || []
  draftStore.refreshList++
  return saved
}

async function saveCurrentDraft() {
  try {
    await persistDraft()
    show.value = false
    await nextTick(() => resetForm())
    return true
  } catch (e) {
    console.error(e)
    ElMessage({
      message: e?.message || t('saveFailMsg'),
      type: 'error',
      plain: true
    })
    return false
  }
}

async function deleteCurrentDraft() {
  const draftId = form.draftId
  const localDraftId = form.localDraftId

  if (draftId) {
    try {
      await draftDelete(draftId)
    } catch (e) {
      console.error(e)
    }
  }

  if (localDraftId) {
    try {
      await db.value.draft.delete(localDraftId)
      await db.value.att.delete(localDraftId)
    } catch (e) {
      console.error(e)
    }
  }

  if (draftId || localDraftId) {
    draftStore.refreshList++
  }
}

async function close() {

  closeOpenSuggest();

  if (!form.content) {
    form.content = editor.value.getContent();
  }

  if (!hasDraftContent()) {
    await deleteCurrentDraft()
    show.value = false
    resetForm()
    return;
  }

  if (form.draftId || form.localDraftId) {
    await saveCurrentDraft()
    return;
  }

  if (backReply.sendType === 'reply' || backReply.sendType === 'forward') {
    let subjectFlag = form.subject === backReply.subject
    let contentFlag = editor.value.getContent() === backReply.content
    let receiveFlag = form.receiveEmail.length === 1 && form.receiveEmail[0] === backReply.receiveEmail[0]
    if (backReply.sendType === 'forward' && form.receiveEmail.length === 0) {
      receiveFlag = true;
    }
    if (subjectFlag && contentFlag && receiveFlag) {
      resetForm();
      return;
    }
  }

  ElMessageBox.confirm(t('saveDraftConfirm'), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    type: 'warning',
    distinguishCancelAndClose: true
  }).then(async () => {
    await saveCurrentDraft()
  }).catch((action) => {
    if (action === 'cancel') {
      show.value = false
      resetForm()
    }
  })

}

</script>
<style>
.write-select .el-select-dropdown__list {
  padding: 4px 4px !important;
}
.write-select .el-select-dropdown__item {
  padding: 0 10px 0 10px;
}

.write-select .el-select-dropdown {
  min-width: 0 !important;
}
</style>
<style scoped lang="scss">
.send {
  position: fixed;
  inset: 0;
  z-index: 200;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(15, 23, 42, 0.42);
  backdrop-filter: blur(4px);
  -webkit-backdrop-filter: blur(4px);

  .write-box {
    background: var(--el-bg-color);
    width: min(1140px, calc(100% - 64px));
    box-shadow: var(--shadow-elevated);
    border: 1px solid var(--light-border-color);
    padding: 16px 20px;
    border-radius: 16px;
    display: grid;
    grid-template-rows: auto 1fr;
    gap: 8px;
    overflow: hidden;

    @media (max-width: 1024px) {
      width: 100%;
      height: 100%;
      border-radius: 0;
      border: 0;
      padding: 12px 14px;
    }

    @media (min-width: 1025px) {
      height: min(780px, calc(100vh - 56px));
    }

    .title {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding-bottom: 10px;
      border-bottom: 1px solid var(--el-border-color-lighter);
      gap: 10px;

      .title-left {
        align-items: center;
        display: flex;
        min-width: 0;
        gap: 8px;
        flex: 1;
      }

      .title-badge {
        width: 32px;
        height: 32px;
        border-radius: 9px;
        background: var(--el-color-primary-light-9);
        color: var(--el-color-primary);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
      }

      .sender {
        font-size: 13px;
        color: var(--secondary-text-color);
        flex-shrink: 0;
      }

      .sender-name {
        font-size: 14px;
        font-weight: 600;
        color: var(--el-text-color-primary);
        flex-shrink: 0;
      }

      .send-email {
        font-size: 13px;
        color: var(--secondary-text-color);
        white-space: nowrap;
        text-overflow: ellipsis;
        overflow: hidden;
      }

      /* 代收邮件回复提示：当前将用主账号（或 replyAccountId）发信 */
      .forward-inline-hint {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        min-width: 0;
        max-width: 320px;
        padding: 2px 7px;
        border-radius: 999px;
        font-size: 11.5px;
        font-weight: 400;
        color: var(--el-color-primary);
        background: var(--el-color-primary-light-9);

        .hint-text {
          overflow: hidden;
          white-space: nowrap;
          text-overflow: ellipsis;
        }

        @media (max-width: 640px) {
          display: none;
        }
      }

      .close-btn {
        width: 32px;
        height: 32px;
        border-radius: 8px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        color: var(--regular-text-color);
        cursor: pointer;
        flex-shrink: 0;
        transition: background-color 0.15s ease, color 0.15s ease;

        &:hover {
          background: var(--base-fill);
          color: var(--el-text-color-primary);
        }
      }
    }

    .container {
      height: 100%;
      min-height: 0;
      display: grid;
      grid-template-rows: auto auto 1fr auto;
      gap: 6px;

      .address-fields {
        display: grid;
      }

      .subject-input {
        padding-bottom: 4px;
      }

      :deep(.el-input-tag) {
        padding-right: 0;
        padding-left: 0;
      }

      :deep(.el-input-tag__suffix) {
        padding-right: 4px;
      }

      :deep(.el-input-tag__prefix) {
        padding-left: 4px;
      }

      :deep(.el-input__wrapper) {
        padding-left: 4px;
        padding-right: 4px;
      }

      :deep(.el-input-tag),
      :deep(.el-input__wrapper),
      :deep(.el-input-tag.is-focused),
      :deep(.el-input-tag.is-hovering),
      :deep(.el-input-tag:hover),
      :deep(.el-input__wrapper.is-focus),
      :deep(.el-input__wrapper:hover) {
        box-shadow: none;
        border-radius: 0;
        border-bottom: 1px solid var(--el-border-color-lighter);
      }

      .address-actions {
        display: flex;
        align-items: center;
        gap: 6px;
        margin-right: 2px;
      }

      .address-toggle {
        border: 1px solid var(--light-border-color);
        background: var(--surface-subtle);
        padding: 3px 8px;
        border-radius: 6px;
        color: var(--regular-text-color);
        font-size: 11.5px;
        font-weight: 600;
        line-height: 1.2;
        cursor: pointer;
        transition: background-color 0.15s ease, color 0.15s ease, border-color 0.15s ease;

        &:hover,
        &:focus {
          background: var(--el-color-primary-light-9);
          border-color: var(--el-color-primary-light-7);
          color: var(--el-color-primary);
        }
      }

      .contact-btn {
        width: 28px;
        height: 28px;
        border-radius: 7px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        transition: background-color 0.15s ease;

        &:hover {
          background: var(--base-fill);
        }
      }

      .item-title {
        font-size: 13px;
        color: var(--secondary-text-color);
        font-weight: 500;
      }

      .button-item {
        display: grid;
        grid-template-columns: auto 1fr auto;
        align-items: center;
        gap: 10px;
        padding-top: 10px;
        border-top: 1px solid var(--el-border-color-lighter);

        .footer-tools {
          display: inline-flex;
          align-items: center;
          gap: 4px;
        }

        .tool-icon-btn {
          width: 34px;
          height: 34px;
          border-radius: 9px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          color: var(--regular-text-color);
          cursor: pointer;
          transition: background-color 0.15s ease, color 0.15s ease;

          &:hover {
            background: var(--base-fill);
            color: var(--el-text-color-primary);
          }
        }

        .att-list {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
          max-height: 82px;
          overflow-y: auto;

          .att-item {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            max-width: 240px;
            height: 30px;
            font-size: 12.5px;
            padding: 0 8px;
            background: var(--surface-subtle);
            border: 1px solid var(--el-border-color-lighter);
            border-radius: 8px;

            .att-filename {
              white-space: nowrap;
              text-overflow: ellipsis;
              overflow: hidden;
              color: var(--el-text-color-primary);
            }

            .att-size {
              color: var(--secondary-text-color);
              font-size: 11.5px;
              flex-shrink: 0;
            }

            .att-del-btn {
              width: 18px;
              height: 18px;
              border-radius: 4px;
              display: inline-flex;
              align-items: center;
              justify-content: center;
              color: var(--secondary-text-color);
              cursor: pointer;
              flex-shrink: 0;

              &:hover {
                background: var(--base-fill);
                color: var(--el-text-color-primary);
              }
            }
          }
        }

        .send-action {
          flex-shrink: 0;
        }
      }
    }
  }
}

.email-row {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

:deep(.el-dialog) {
  width: 420px !important;
  @media (max-width: 460px) {
    width: calc(100% - 40px) !important;
    margin-right: 20px !important;
    margin-left: 20px !important;
  }
}

.contacts-bottom {
  display: flex;
  justify-content: end;
  margin-top: 10px;
}

.contacts-table :deep(.el-table__row) {
  cursor: pointer;
}

.add-contact {
  color: var(--regular-text-color)
}

.write-select {
  position: absolute;
  width: 300px;
  left: 60px;
  z-index: 0;
  opacity: 0;
  pointer-events: none;
}

.icon {
  cursor: pointer;
}

.undo-send-bar {
  position: fixed;
  right: 24px;
  bottom: 24px;
  z-index: 300;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 12px 10px 16px;
  border-radius: 12px;
  background: var(--el-bg-color);
  border: 1px solid var(--light-border-color);
  box-shadow: var(--shadow-elevated);

  .undo-text {
    font-size: 13px;
    color: var(--el-text-color-primary);
    font-variant-numeric: tabular-nums;
  }

  .undo-btn {
    height: 28px;
    padding: 0 12px;
    border: 0;
    border-radius: 8px;
    background: var(--el-color-primary);
    color: #fff;
    font-size: 12.5px;
    font-weight: 500;
    cursor: pointer;

    &:hover {
      filter: brightness(1.05);
    }
  }

  @media (max-width: 767px) {
    right: 12px;
    left: 12px;
    bottom: 12px;
    justify-content: space-between;
  }
}
</style>
