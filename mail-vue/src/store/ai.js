import { defineStore } from 'pinia';
import { aiMeta } from '@/request/ai.js';

// 入站 AI 元数据：按 emailId 缓存，列表/详情/WS 推送共用同一份数据。
export const useAiStore = defineStore('ai', {
	state: () => ({
		enabled: false,
		inboundEnabled: false,
		semanticEnabled: false,
		activeLimit: 0,
		activeUsed: 0,
		day: '',
		loaded: false,
		loading: false,
		metaMap: {}
	}),
	actions: {
		async load(emailIds = []) {
			const ids = [...new Set(emailIds.map(Number).filter(id => Number.isInteger(id) && id > 0))];
			if (ids.length === 0 || this.loading) {
				return;
			}
			this.loading = true;
			try {
				const data = await aiMeta(ids);
				this.enabled = Boolean(data?.enabled);
				this.inboundEnabled = Boolean(data?.inboundEnabled);
				this.semanticEnabled = Boolean(data?.semanticEnabled);
				this.activeLimit = Number(data?.activeLimit || 0);
				this.activeUsed = Number(data?.activeUsed || 0);
				this.day = data?.day || '';
				this.loaded = true;

				for (const [emailId, meta] of Object.entries(data?.items || {})) {
					if (meta) {
						this.metaMap[emailId] = meta;
					}
				}
			} catch (e) {
				console.warn('load ai meta failed', e?.message || e);
			} finally {
				this.loading = false;
			}
		},

		// WS 推送：只补当前用户的单封元数据，不触发额外请求。
		applyPush(payload) {
			if (payload?.emailId && payload?.meta) {
				this.metaMap[payload.emailId] = payload.meta;
			}
		},

		merge(emailId, meta) {
			if (emailId && meta) {
				this.metaMap[emailId] = meta;
			}
		},

		metaOf(emailId) {
			return this.metaMap[emailId] || null;
		}
	}
});
