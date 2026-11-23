import { defineStore } from 'pinia'
import { EmailUnreadEnum } from '@/enums/email-enum.js'
import { sanitizeEmailHtml } from '@/utils/email-html.js'
import { emailUnreadCount } from '@/request/email.js'

const THREAD_MODE_KEY = 'mail-thread-mode'

let unreadTimer = null
// 未读角标请求序号：并发时只认最后一次请求的结果，避免旧响应把新数字盖回去。
let unreadSeq = 0
// 本地已读/未读写入代号：计数请求发出后只要又发生过写入，这次返回的数字就可能早于写入，
// 必须丢弃重拉，否则已读后刚降下去的数字会被一个「旧」响应重新盖回来。
let unreadWriteSeq = 0
// 未读数请求失败后的重试次数（成功后清零）。失败就停在本地乐观值上，角标会长期对不上。
let unreadRetryCount = 0

export const useEmailStore = defineStore('email', {
    state: () => ({
        deleteIds: 0,
        starScroll: null,
        emailScroll: null,
        trashScroll: null,
        cancelStarEmailId: 0,
        addStarEmailId: 0,
        contentData: {
            email: null,
            delType: null,
            showStar: true,
            showReply: true,
            showUnread: false,
            mailbox: ''
        },
        sendScroll: null,
        detailMap: {},
        unreadTotal: 0,
        unreadByAccount: {},
        threadMode: localStorage.getItem(THREAD_MODE_KEY) === '1',
        // 高级搜索条件；archived 由列表页决定（收件箱 0 / 归档 1 / 全部邮件不传）
        searchParams: {
            text: '',
            type: 'subject',
            startDate: '',
            endDate: '',
            unreadOnly: 0,
            starredOnly: 0,
            hasAtt: 0,
            domain: '',
            labelId: 0
        },
    }),
    persist: {
        pick: ['contentData'],
    },
    actions: {
        setSearchParams(params) {
            this.searchParams = {
                ...this.searchParams,
                ...params,
            }
        },
        resetSearchParams() {
            this.searchParams = {
                text: '',
                type: 'subject',
                startDate: '',
                endDate: '',
                unreadOnly: 0,
                starredOnly: 0,
                hasAtt: 0,
                domain: '',
                labelId: 0
            }
        },
        setThreadMode(value) {
            this.threadMode = Boolean(value)
            localStorage.setItem(THREAD_MODE_KEY, this.threadMode ? '1' : '0')
        },
        // 未读角标：延迟合并，避免一次批量操作触发多次请求。
        refreshUnread(delay = 300) {
            if (unreadTimer) {
                clearTimeout(unreadTimer)
            }
            unreadTimer = setTimeout(() => {
                unreadTimer = null
                void this.fetchUnread()
            }, delay)
        },
        // 立即拉取未读角标；只认最后一次请求的结果。调用前应确保写操作已完成。
        async fetchUnread() {
            const seq = ++unreadSeq
            const writeSeq = unreadWriteSeq
            try {
                const data = await emailUnreadCount()
                if (seq !== unreadSeq) {
                    return
                }
                // 请求期间又做了已读/未读写入：这次结果可能早于写入（跨地域读或慢请求），
                // 丢弃并按最新状态重拉，避免把旧数字写回标题/侧栏。
                if (writeSeq !== unreadWriteSeq) {
                    this.refreshUnread(0)
                    return
                }
                unreadRetryCount = 0
                this.unreadTotal = Number(data?.total || 0)
                const map = {}
                for (const row of data?.accounts || []) {
                    map[row.accountId] = Number(row.unread || 0)
                }
                this.unreadByAccount = map
            } catch (e) {
                console.error(e)
                // 失败时不能把角标留在本地乐观值上：退避重试，保证最终与服务端一致。
                if (seq === unreadSeq && unreadRetryCount < 2) {
                    unreadRetryCount += 1
                    this.refreshUnread(1200 * unreadRetryCount)
                }
            }
        },
        // 本地乐观调整未读角标：打开/标记邮件时立即反馈，随后由 fetchUnread 以服务端为准。
        adjustUnread(accountId, delta = 0) {
            const step = Number(delta)
            if (!Number.isFinite(step) || step === 0) {
                return
            }
            // 记一次本地写入：此刻之前发出的计数请求都不能再作用到这个状态上。
            unreadWriteSeq += 1
            this.unreadTotal = Math.max(0, Number(this.unreadTotal || 0) + step)
            const key = Number(accountId)
            if (!key) {
                return
            }
            this.unreadByAccount = {
                ...this.unreadByAccount,
                [key]: Math.max(0, Number(this.unreadByAccount?.[key] || 0) + step)
            }
        },
        fetchList(request) {
            return request(0).then(data => {
                request(1).then(fullData => {
                    const list = Array.isArray(fullData) ? fullData : fullData?.list
                    this.applyFullList(list)
                }).catch(e => {
                    console.error(e)
                })
                return data
            })
        },
        applyFullList(list) {
            if (!list?.length) return
            const currentId = this.contentData.email?.emailId
            for (const item of list) {
                if (!item?.emailId) continue
                if (item.content) item.content = sanitizeEmailHtml(item.content)
                if (!item.attList) item.attList = []
                if (!item.labels) item.labels = []
                // 完整列表可能早于「标已读」返回，避免把本地已读状态盖回未读
                const prev = this.detailMap[item.emailId]
                const keepRead = prev?.unread === EmailUnreadEnum.READ
                    || (currentId === item.emailId && this.contentData.email?.unread === EmailUnreadEnum.READ)
                if (keepRead) {
                    item.unread = EmailUnreadEnum.READ
                }
                this.detailMap[item.emailId] = item
                if (currentId && item.emailId === currentId) {
                    this.contentData.email = item
                }
            }
        },
        toContentEmail(email) {
            const id = email?.emailId
            if (id && this.detailMap[id]) {
                return this.detailMap[id]
            }
            return {
                ...email,
                emailId: id || 0,
                content: '',
                text: '',
                attList: [],
                labels: email?.labels || [],
                recipient: email?.recipient || '[]',
            }
        },
        markListRead(emailId) {
            const scrolls = [this.emailScroll, this.starScroll, this.sendScroll, this.trashScroll]
            for (const scroll of scrolls) {
                const list = scroll?.emailList
                if (!list?.length) continue
                const item = list.find(e => e.emailId === emailId)
                if (item) item.unread = EmailUnreadEnum.READ
            }
        },
        markListUnread(emailId) {
            const scrolls = [this.emailScroll, this.starScroll, this.sendScroll, this.trashScroll]
            for (const scroll of scrolls) {
                const list = scroll?.emailList
                if (!list?.length) continue
                const item = list.find(e => e.emailId === emailId)
                if (item) item.unread = EmailUnreadEnum.UNREAD
            }
        },
    },
})
