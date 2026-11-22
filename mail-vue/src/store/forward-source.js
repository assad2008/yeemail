import { defineStore } from 'pinia'
import { forwardSourceList } from '@/request/forward-source.js'

// 代收来源的全局缓存：列表徽章、详情提示、回复账号切换都靠它把 accountId 映射回来源。
export const useForwardSourceStore = defineStore('forwardSource', {
    state: () => ({
        list: [],
        loaded: false,
        loading: false,
        // 配置向导是否打开：打开时确认信由向导卡片展示，不再弹全局通知
        wizardOpen: false,
        // 最近一次收到的转发确认信推送（向导据此实时刷出确认卡片）
        verifyEvent: null
    }),
    actions: {
        async refresh() {
            if (this.loading) {
                return this.list
            }
            this.loading = true
            try {
                const list = await forwardSourceList()
                this.list = Array.isArray(list) ? list : []
                this.loaded = true
                return this.list
            } finally {
                this.loading = false
            }
        },
        sourceOf(accountId) {
            const id = Number(accountId) || 0
            if (!id) return null
            return this.list.find(item => Number(item.accountId) === id) || null
        },
        sourceById(sourceId) {
            const id = Number(sourceId) || 0
            if (!id) return null
            return this.list.find(item => Number(item.sourceId) === id) || null
        },
        upsert(source) {
            if (!source?.sourceId) return
            const index = this.list.findIndex(item => Number(item.sourceId) === Number(source.sourceId))
            if (index > -1) {
                this.list.splice(index, 1, { ...this.list[index], ...source })
            } else {
                this.list.push(source)
            }
        },
        removeById(sourceId) {
            const index = this.list.findIndex(item => Number(item.sourceId) === Number(sourceId))
            if (index > -1) {
                this.list.splice(index, 1)
            }
        },
        applyVerifyEvent(payload) {
            this.verifyEvent = payload
            const source = this.sourceById(payload?.sourceId)
            if (source) {
                source.verifyEmailId = Number(payload.emailId || 0)
                source.status = 'pending'
            }
        },
        statusOf(accountId) {
            return this.sourceOf(accountId)?.status || ''
        }
    }
})
