<template>
  <emailScroll ref="scroll"
               :allow-star="false"
               :getEmailList="getEmailList"
               :emailDelete="emailDelete"
               :star-add="starAdd"
               :star-cancel="starCancel"
               @jump="jumpContent"
               actionLeft="6px"
               :show-account-icon="false"
               :show-first-loading="false"
               :showStar="false"
               @delete-draft="deleteDraft"
               :type="'draft'"
  >
    <template #name="props">
      <span class="send-email">{{ props.email.receiveEmail?.join(',') || '(' + $t('noRecipient') + ')' }}</span>
    </template>
    <template #subject="props">
      {{ props.email.subject || '(' + $t('noSubject') + ')' }}
    </template>
  </emailScroll>
</template>

<script setup>
import emailScroll from "@/components/email-scroll/index.vue"
import {emailDelete} from "@/request/email.js";
import {starAdd, starCancel} from "@/request/star.js";
import {defineOptions, onMounted, ref, watch} from "vue";
import {useUiStore} from "@/store/ui.js";
import {userDraftStore} from "@/store/draft.js";
import db from "@/db/db.js"
import {draftDelete, draftDetail, draftList, draftSave} from "@/request/draft.js";
import {prepareDraftAttachments} from "@/utils/draft.js";

defineOptions({
  name: 'draft'
})

const draftStore = userDraftStore();
const uiStore = useUiStore();
const scroll = ref({})

onMounted(async () => {
  const migrated = await migrateLocalDrafts()
  if (migrated > 0) {
    await refreshAfterMigration()
  }
})

// 迁移可能和列表首屏请求并发；等首屏结束后再强制刷新一次，避免列表停留在本地旧数据。
async function refreshAfterMigration() {
  for (let i = 0; i < 20; i++) {
    if (scroll.value?.firstLoad === false) {
      break
    }
    await new Promise(resolve => setTimeout(resolve, 100))
  }
  scroll.value?.refreshList?.()
}

watch(() => draftStore.refreshList, async () => {
  const {list} = await getEmailList();
  scroll.value.emailList.length = 0
  scroll.value.handleList(list);
  scroll.value.emailList.push(...list)
})

// 服务端草稿为主；迁移失败/接口不可用时，把本地 IndexedDB 草稿合并进来兜底。
async function getEmailList() {
  const localList = await readLocalDrafts()
  let serverList = []

  try {
    serverList = await draftList({size: 100})
  } catch (e) {
    console.error(e)
  }

  const serverClients = new Set(serverList.map(item => item.clientId).filter(Boolean))
  const pendingLocal = localList.filter(item => !serverClients.has(item.clientId))
  const list = [...pendingLocal, ...serverList].sort((a, b) => {
    return String(b.updateTime || b.createTime || '').localeCompare(String(a.updateTime || a.createTime || ''))
  })

  return {list}
}

async function readLocalDrafts() {
  try {
    const rows = await db.value.draft.toArray()
    if (rows.length === 0) {
      return []
    }

    const attRows = await db.value.att.toArray()
    const attMap = new Map(attRows.map(row => [row.draftId, row.attachments || []]))

    return rows.map(row => {
      const localId = row.draftId
      return {
        ...row,
        // 负数 id 只用于列表内区分本地草稿，避免和服务端 draftId 撞号。
        draftId: -Math.abs(localId),
        localId,
        __local: true,
        clientId: row.clientId || `local-${localId}`,
        receiveEmail: row.receiveEmail || [],
        ccEmail: row.ccEmail || [],
        bccEmail: row.bccEmail || [],
        attachments: attMap.get(localId) || []
      }
    })
  } catch (e) {
    console.error(e)
    return []
  }
}

// 把浏览器里的旧草稿搬到服务端：附件先上传，成功后删除本地行；失败则保留，下次再试。
async function migrateLocalDrafts() {
  let rows = []
  try {
    rows = await db.value.draft.toArray()
  } catch (e) {
    return 0
  }

  let migrated = 0

  for (const row of rows) {
    try {
      const attRow = await db.value.att.get(row.draftId)
      const attachments = await prepareDraftAttachments(attRow?.attachments || [])

      await draftSave({
        clientId: row.clientId || `local-${row.draftId}`,
        accountId: row.accountId || 0,
        receiveEmail: row.receiveEmail || [],
        ccEmail: row.ccEmail || [],
        bccEmail: row.bccEmail || [],
        subject: row.subject || '',
        content: row.content || '',
        text: row.text || '',
        manyType: row.manyType || 'together',
        sendType: row.sendType || '',
        replyEmailId: row.emailId || 0,
        attachments
      })

      await db.value.draft.delete(row.draftId)
      await db.value.att.delete(row.draftId)
      migrated++
    } catch (e) {
      console.error('draft migrate failed', e)
    }
  }

  return migrated
}

async function deleteDraft(draftIds) {
  const current = scroll.value.emailList || []
  const localIds = []
  const serverIds = []

  for (const draftId of draftIds) {
    const item = current.find(email => email.draftId === draftId)
    if (item?.__local) {
      localIds.push(item.localId)
    } else {
      serverIds.push(draftId)
    }
  }

  if (localIds.length > 0) {
    await db.value.draft.bulkDelete(localIds)
    await db.value.att.bulkDelete(localIds)
  }

  if (serverIds.length > 0) {
    try {
      await draftDelete(serverIds.join(','))
    } catch (e) {
      console.error(e)
    }
  }

  draftStore.refreshList++
}

async function jumpContent(email) {
  if (email.__local) {
    uiStore.writerRef.openDraft(email);
    return
  }

  try {
    const detail = await draftDetail(email.draftId)
    uiStore.writerRef.openDraft(detail);
  } catch (e) {
    console.error(e)
    draftStore.refreshList++
  }
}

</script>
<style>
.send-email {
  font-weight: normal;
}
</style>
