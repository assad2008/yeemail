import analysisDao from '../dao/analysis-dao';
import aiUsageDao from '../dao/ai-usage-dao';
import orm from '../entity/orm';
import email from '../entity/email';
import { desc, count, eq, and, ne, isNotNull } from 'drizzle-orm';
import { emailConst } from '../const/entity-const';
import kvConst from '../const/kv-const';
import dayjs from 'dayjs';
import { toUtc } from '../utils/date-uitil';
const analysisService = {

	async echarts(c, params) {
		if (!this.analysisCacheEnabled(c)) {
			return await this.queryEcharts(c, params);
		}

		const cacheKey = this.echartsCacheKey(params);
		const cache = await c.env.kv.get(cacheKey, { type: 'json' });

		if (cache) {
			return cache;
		}

		return await this.refreshEchartsCacheByKey(c, cacheKey);
	},

	async refreshEchartsCacheByKey(c, cacheKey) {
		const params = this.echartsParamsByCacheKey(cacheKey);
		const data = await this.queryEcharts(c, params);
		await c.env.kv.put(cacheKey, JSON.stringify(data));
		return data;
	},

	async refreshEchartsCache(c) {
		if (!this.analysisCacheEnabled(c)) {
			return;
		}

		const { keys } = await c.env.kv.list({ prefix: kvConst.ANALYSIS_ECHARTS });

		await Promise.all(keys.map(key => this.refreshEchartsCacheByKey(c, key.name)));
	},

	async queryEcharts(c, params) {

		const { timeZone } = params;

		let utcDate = toUtc().startOf('day');

		let localDate = utcDate.tz(timeZone);

		utcDate = dayjs(utcDate.format('YYYY-MM-DD HH:mm:ss'))

		localDate = dayjs(localDate.format('YYYY-MM-DD HH:mm:ss'))

		//获取时差
		const diffHours = localDate.diff(utcDate, 'hour',true);


		const [
			numberCount,
			nameRatio,
			userDayCountRaw,
			receiveDayCountRaw,
			sendDayCountRaw,
			daySendTotalRaw
		] = await Promise.all([
			analysisDao.numberCount(c),

			orm(c)
				.select({ name: email.name, total: count() })
				.from(email)
				.where(and(eq(email.type, emailConst.type.RECEIVE), isNotNull(email.name),ne(email.name,'noreply'), ne(email.name,'')))
				.groupBy(email.name)
				.orderBy(desc(count()))
				.limit(6),


			analysisDao.userDayCount(c, diffHours),
			analysisDao.receiveDayCount(c, diffHours),
			analysisDao.sendDayCount(c, diffHours),

			c.env.kv.get(kvConst.SEND_DAY_COUNT + dayjs().format('YYYY-MM-DD')),
		]);


		const userDayCount = this.filterEmptyDay(userDayCountRaw, timeZone);
		const receiveDayCount = this.filterEmptyDay(receiveDayCountRaw, timeZone);
		const sendDayCount = this.filterEmptyDay(sendDayCountRaw, timeZone);

		const daySendTotal = daySendTotalRaw || 0;

		return {
			numberCount,
			userDayCount,
			receiveRatio: {
				nameRatio
			},
			emailDayCount: {
				receiveDayCount,
				sendDayCount
			},
			daySendTotal: Number(daySendTotal)
		};
	},

	filterEmptyDay(data, timeZone) {
		const today = toUtc().tz(timeZone).subtract(1, 'day');
		const previousDays = Array.from({ length: 15 }, (_, i) => {
			return today.subtract(i, 'day').format('YYYY-MM-DD');
		}).reverse();

		return  previousDays.map(day => {
			const index = data.findIndex(item => item.date === day)
			const total = index > - 1 ? data[index].total : 0
			return {date: day,total}
		})

	},

	echartsCacheKey(params = {}) {
		return kvConst.ANALYSIS_ECHARTS + encodeURIComponent(params.timeZone || 'UTC');
	},

	echartsParamsByCacheKey(cacheKey) {
		return {
			timeZone: decodeURIComponent(cacheKey.replace(kvConst.ANALYSIS_ECHARTS, ''))
		};
	},

	analysisCacheEnabled(c) {
		return c.env.analysis_cache === true || c.env.analysis_cache === 'true';
	},

	// AI 用量：独立接口，避免把原有 echarts 首屏拖慢；days 只允许 7/15/30。
	async aiUsage(c, params) {
		const days = [7, 15, 30].includes(Number(params?.days)) ? Number(params.days) : 15;
		const { startDay, today } = this.aiUsageDays(days);

		const [overviewRow, trendRows, actionRows, modelRows, userRows] = await Promise.all([
			aiUsageDao.overview(c, { startDay, today }),
			aiUsageDao.dailyTrend(c, { startDay }),
			aiUsageDao.byAction(c, { startDay }),
			aiUsageDao.byModel(c, { startDay }),
			aiUsageDao.topUsers(c, { startDay })
		]);

		const overview = {
			totalTokens: Number(overviewRow?.totalTokens || 0),
			promptTokens: Number(overviewRow?.promptTokens || 0),
			completionTokens: Number(overviewRow?.completionTokens || 0),
			requestCount: Number(overviewRow?.requestCount || 0),
			successCount: Number(overviewRow?.successCount || 0),
			failCount: Number(overviewRow?.failCount || 0),
			cacheHitCount: Number(overviewRow?.cacheHitCount || 0),
			estimatedCount: Number(overviewRow?.estimatedCount || 0),
			latencyMsSum: Number(overviewRow?.latencyMsSum || 0),
			todayTokens: Number(overviewRow?.todayTokens || 0),
			todayRequests: Number(overviewRow?.todayRequests || 0),
			todayCacheHits: Number(overviewRow?.todayCacheHits || 0)
		};

		const requests = overview.requestCount;
		const cacheHits = overview.cacheHitCount;
		overview.successRate = requests + cacheHits > 0
			? Math.round((overview.successCount / Math.max(1, requests)) * 1000) / 10
			: 0;
		overview.cacheRate = requests + cacheHits > 0
			? Math.round((cacheHits / (requests + cacheHits)) * 1000) / 10
			: 0;
		overview.avgLatencyMs = requests > 0 ? Math.round(overview.latencyMsSum / requests) : 0;

		const trendMap = new Map((trendRows.results || []).map(row => [row.day, row]));
		const dailyTrend = [];
		for (let i = 0; i < days; i++) {
			const day = this.addDays(startDay, i);
			const row = trendMap.get(day);
			dailyTrend.push({
				day,
				promptTokens: Number(row?.promptTokens || 0),
				completionTokens: Number(row?.completionTokens || 0),
				totalTokens: Number(row?.totalTokens || 0),
				requestCount: Number(row?.requestCount || 0),
				cacheHitCount: Number(row?.cacheHitCount || 0)
			});
		}

		return {
			days,
			startDay,
			today,
			overview,
			dailyTrend,
			byAction: (actionRows.results || []).map(row => ({
				action: row.action,
				totalTokens: Number(row.totalTokens || 0),
				requestCount: Number(row.requestCount || 0)
			})),
			byModel: (modelRows.results || []).map(row => ({
				provider: row.provider,
				model: row.model,
				promptTokens: Number(row.promptTokens || 0),
				completionTokens: Number(row.completionTokens || 0),
				totalTokens: Number(row.totalTokens || 0),
				requestCount: Number(row.requestCount || 0),
				avgLatencyMs: Number(row.requestCount || 0) > 0
					? Math.round(Number(row.latencyMsSum || 0) / Number(row.requestCount))
					: 0
			})),
			topUsers: (userRows.results || []).map(row => ({
				userId: Number(row.userId),
				email: row.email || '',
				totalTokens: Number(row.totalTokens || 0),
				requestCount: Number(row.requestCount || 0)
			}))
		};
	},

	aiUsageDays(days) {
		const now = new Date();
		const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
		const start = new Date(today.getTime() - (days - 1) * 24 * 60 * 60 * 1000);
		return {
			startDay: start.toISOString().slice(0, 10),
			today: today.toISOString().slice(0, 10)
		};
	},

	addDays(day, offset) {
		const date = new Date(`${day}T00:00:00Z`);
		date.setUTCDate(date.getUTCDate() + offset);
		return date.toISOString().slice(0, 10);
	}
}

export default  analysisService
