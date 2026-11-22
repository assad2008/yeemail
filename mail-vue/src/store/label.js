import { defineStore } from 'pinia'
import { labelList } from '@/request/label'

export const useLabelStore = defineStore('label', {
    state: () => ({
        labels: [],
        loading: false,
        loaded: false
    }),
    getters: {
        folders: (state) => state.labels.filter(item => item.type === 1),
        tags: (state) => state.labels.filter(item => item.type === 0)
    },
    actions: {
        async refresh(force = false) {
            if (this.loading) {
                return this.labels
            }
            if (this.loaded && !force) {
                return this.labels
            }
            this.loading = true
            try {
                const list = await labelList()
                this.labels = Array.isArray(list) ? list : []
                this.loaded = true
            } catch (e) {
                console.error(e)
            } finally {
                this.loading = false
            }
            return this.labels
        },
        reset() {
            this.labels = []
            this.loaded = false
        }
    }
})
