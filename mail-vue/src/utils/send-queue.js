import db from '@/db/db.js'
import { emailSend } from '@/request/email.js'
import { contactRecord } from '@/request/contact.js'
import { draftDelete } from '@/request/draft.js'
import { useEmailStore } from '@/store/email.js'
import { userDraftStore } from '@/store/draft.js'
import { useUserStore } from '@/store/user.js'
import i18n from '@/i18n/index.js'
import router from '@/router/index.js'
import { ElMessage, ElNotification } from 'element-plus'

const UNDO_KEY = 'mail-undo-seconds'
const DEFAULT_UNDO_SECONDS = 8
const timers = new Map()
let flushing = false

function t(key, values) {
    return i18n.global.t(key, values)
}

export function getUndoSeconds() {
    // 未设置时 localStorage.getItem 返回 null，Number(null) === 0，
    // 直接转数字会把默认值 8 秒吃掉，等于没有撤销窗口。
    const raw = localStorage.getItem(UNDO_KEY)

    if (raw === null || raw === '') {
        return DEFAULT_UNDO_SECONDS
    }

    const value = Number(raw)

    if (!Number.isFinite(value) || value < 0) {
        return DEFAULT_UNDO_SECONDS
    }

    return Math.min(value, 30)
}

export function setUndoSeconds(seconds) {
    localStorage.setItem(UNDO_KEY, String(Number(seconds) || 0))
}

// 只保留发送需要的字段，避免把响应式代理写进 IndexedDB。
export function snapshotForm(form) {
    return {
        sendEmail: form.sendEmail,
        receiveEmail: [...form.receiveEmail],
        ccEmail: [...form.ccEmail],
        bccEmail: [...form.bccEmail],
        accountId: form.accountId,
        name: form.name,
        subject: form.subject,
        content: form.content,
        text: form.text,
        sendType: form.sendType,
        manyType: form.manyType,
        emailId: form.emailId || 0,
        // 附件可能是内存里的 base64，也可能是草稿的 key，统一浅拷贝保留全部字段。
        attachments: (form.attachments || []).map(item => ({ ...item })),
        draftId: form.draftId || null,
        localDraftId: form.localDraftId || 0
    }
}

export async function enqueueSend(form) {
    const snapshot = snapshotForm(form)
    const now = Date.now()
    const record = {
        ...snapshot,
        createdAt: now,
        dueAt: now + getUndoSeconds() * 1000,
        key: `p${now}${Math.random().toString(16).slice(2)}`
    }

    try {
        record.id = await db.value.pending.add(record)
    } catch (e) {
        console.error(e)
        record.id = 0
    }

    return record
}

function recordKey(record) {
    return record?.key || record?.id
}

function clearTimer(id) {
    const timer = timers.get(id)
    if (timer) {
        clearTimeout(timer)
        timers.delete(id)
    }
}

export async function cancelSend(record) {
    if (!record) return null
    clearTimer(recordKey(record))
    if (record.id) {
        try {
            await db.value.pending.delete(record.id)
        } catch (e) {
            console.error(e)
        }
    }
    return record
}

async function cleanDraft(record) {
    if (record.draftId) {
        try {
            await draftDelete(record.draftId)
        } catch (e) {
            console.error(e)
        }
    }
    if (record.localDraftId) {
        try {
            await db.value.draft.delete(record.localDraftId)
            await db.value.att.delete(record.localDraftId)
        } catch (e) {
            console.error(e)
        }
    }
    if (record.draftId || record.localDraftId) {
        userDraftStore().refreshList++
    }
}

function recordAddresses(record) {
    const seen = new Set()
    const addresses = []
    for (const address of [...(record.receiveEmail || []), ...(record.ccEmail || []), ...(record.bccEmail || [])]) {
        const key = String(address || '').trim().toLowerCase()
        if (!key || seen.has(key)) continue
        seen.add(key)
        addresses.push(String(address).trim())
    }
    if (addresses.length > 0) {
        contactRecord(addresses).catch(e => console.error(e))
    }
}

async function dispatch(record, callbacks = {}) {
    clearTimer(recordKey(record))

    // 先落库删除再发信：页面在发送途中被刷新时不会重发，避免重复投递。
    if (record.id) {
        try {
            await db.value.pending.delete(record.id)
        } catch (e) {
            console.error(e)
        }
        record.id = 0
    }

    const loading = ElMessage({
        message: t('sending'),
        duration: 0,
        plain: true
    })

    try {
        const result = await emailSend(record, () => {})
        const list = Array.isArray(result) ? result : (result?.emails || [])
        const emailStore = useEmailStore()
        list.forEach(item => emailStore.sendScroll?.addItem(item))
        emailStore.refreshUnread()

        useUserStore().refreshUserInfo()
        recordAddresses(record)
        await cleanDraft(record)

        if (result?.failedRecipients?.length) {
            ElNotification({
                title: t('partialSendMsg', { count: list.length, failed: result.failedRecipients.length }),
                type: 'warning',
                message: result.error,
                position: 'bottom-right'
            })
        } else {
            ElNotification({
                title: t('sendSuccessMsg'),
                type: 'success',
                message: list[0]?.subject || record.subject,
                position: 'bottom-right'
            })
        }

        callbacks.onSent?.(list, result)
        return { ok: true, list, result }
    } catch (e) {
        console.error(e)
        if (e?.code === 401) {
            localStorage.removeItem('token')
            router.replace('/login')
        }
        ElNotification({
            title: t('sendFailMsg'),
            type: e?.code === 403 ? 'warning' : 'error',
            message: e?.message || '',
            position: 'bottom-right'
        })
        callbacks.onError?.(e)
        return { ok: false, error: e }
    } finally {
        loading.close()
        if (record.id) {
            try {
                await db.value.pending.delete(record.id)
            } catch (e) {
                console.error(e)
            }
        }
    }
}

// 开始倒计时，到点后真正发信。
export function scheduleSend(record, callbacks = {}) {
    const delay = Math.max(0, Number(record.dueAt || 0) - Date.now())
    const timer = setTimeout(() => {
        timers.delete(recordKey(record))
        void dispatch(record, callbacks)
    }, delay)
    timers.set(recordKey(record), timer)
    return timer
}

// 撤销前确认还停留在倒计时里，已经开始投递就不能再恢复草稿，避免重复发送。
export function isSendScheduled(record) {
    if (!record) return false
    if (timers.has(recordKey(record))) return true
    return Number(record.dueAt || 0) > Date.now()
}

export async function sendNow(record, callbacks = {}) {
    return dispatch(record, callbacks)
}

// 页面重新打开时，把上次没发出去的邮件补发掉（用户已经点过发送）。
export async function flushPendingSends() {
    if (flushing) return
    if (!localStorage.getItem('token')) return
    flushing = true
    try {
        const rows = await db.value.pending.toArray()
        for (const record of rows) {
            if (Number(record.dueAt) > Date.now()) {
                scheduleSend(record)
            } else {
                await dispatch(record)
            }
        }
    } catch (e) {
        console.error(e)
    } finally {
        flushing = false
    }
}
