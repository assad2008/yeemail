import { defineStore } from 'pinia'
import { EmailUnreadEnum } from '@/enums/email-enum.js'
import { sanitizeEmailHtml } from '@/utils/email-html.js'
import { emailUnreadCount } from '@/request/email.js'

const THREAD_MODE_KEY = 'mail-thread-mode'

let unreadTimer = null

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
            unreadTimer = setTimeout(async () => {
                unreadTimer = null
                try {
                    const data = await emailUnreadCount()
                    this.unreadTotal = Number(data?.total || 0)
                    const map = {}
                    for (const row of data?.accounts || []) {
                        map[row.accountId] = Number(row.unread || 0)
                    }
                    this.unreadByAccount = map
                } catch (e) {
                    console.error(e)
                }
            }, delay)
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
