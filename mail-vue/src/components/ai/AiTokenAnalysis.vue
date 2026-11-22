<template>
  <section ref="rootRef" class="ai-usage">
    <div class="ai-usage-head">
      <div class="ai-usage-title">
        <Icon icon="mdi:chart-box-outline" width="18" height="18" />
        <span>{{ $t('aiUsageTitle') }}</span>
      </div>
      <el-radio-group v-model="days" size="small">
        <el-radio-button :value="7">{{ $t('aiLastDays', { days: 7 }) }}</el-radio-button>
        <el-radio-button :value="15">{{ $t('aiLastDays', { days: 15 }) }}</el-radio-button>
        <el-radio-button :value="30">{{ $t('aiLastDays', { days: 30 }) }}</el-radio-button>
      </el-radio-group>
    </div>

    <div v-loading="loading" class="ai-usage-body">
      <div v-if="empty" class="ai-empty">
        <el-empty :description="$t('aiNoData')" :image-size="72">
          <div class="ai-empty-hint">{{ $t('aiNoDataHint') }}</div>
        </el-empty>
      </div>

      <template v-else-if="data">
        <div class="ai-kpi">
          <div class="ai-kpi-item">
            <div class="ai-kpi-label">{{ $t('aiTotalTokens') }}</div>
            <div class="ai-kpi-value">{{ compact(overview.totalTokens) }}</div>
            <div class="ai-kpi-sub">
              {{ $t('aiPromptTokens') }} {{ compact(overview.promptTokens) }} ·
              {{ $t('aiCompletionTokens') }} {{ compact(overview.completionTokens) }}
            </div>
          </div>
          <div class="ai-kpi-item">
            <div class="ai-kpi-label">{{ $t('aiTodayTokens') }}</div>
            <div class="ai-kpi-value">{{ compact(overview.todayTokens) }}</div>
            <div class="ai-kpi-sub">{{ $t('aiTodayCalls', { count: overview.todayRequests }) }}</div>
          </div>
          <div class="ai-kpi-item">
            <div class="ai-kpi-label">{{ $t('aiCacheSaved') }}</div>
            <div class="ai-kpi-value">{{ overview.cacheRate }}%</div>
            <div class="ai-kpi-sub">{{ $t('aiCacheHits', { count: overview.cacheHitCount }) }}</div>
          </div>
          <div class="ai-kpi-item">
            <div class="ai-kpi-label">{{ $t('aiHealth') }}</div>
            <div class="ai-kpi-value">{{ overview.successRate }}%</div>
            <div class="ai-kpi-sub">{{ $t('aiAvgLatency', { ms: overview.avgLatencyMs }) }}</div>
          </div>
        </div>

        <div class="ai-charts">
          <div class="ai-chart-card">
            <div class="ai-chart-title">{{ $t('aiTokenTrend') }}</div>
            <div ref="trendRef" class="ai-chart"></div>
          </div>
          <div class="ai-chart-card">
            <div class="ai-chart-title">{{ $t('aiByAction') }}</div>
            <div ref="actionRef" class="ai-chart"></div>
          </div>
        </div>

        <div class="ai-charts">
          <div class="ai-chart-card">
            <div class="ai-chart-title">{{ $t('aiByModel') }}</div>
            <div ref="modelRef" class="ai-chart"></div>
          </div>
          <div class="ai-chart-card">
            <div class="ai-chart-title">{{ $t('aiTopUsers') }}</div>
            <div v-if="!topUsers.length" class="ai-chart-empty">{{ $t('aiNoData') }}</div>
            <div v-else class="ai-users">
              <div v-for="user in topUsers" :key="user.userId" class="ai-user">
                <div class="ai-user-top">
                  <span class="ai-user-email" :title="user.email">{{ user.email || $t('aiUnknownUser') }}</span>
                  <span class="ai-user-token">{{ compact(user.totalTokens) }}</span>
                </div>
                <div class="ai-user-bar">
                  <span :style="{ width: userPercent(user) + '%' }"></span>
                </div>
                <div class="ai-user-sub">{{ $t('aiCallsCount', { count: user.requestCount }) }}</div>
              </div>
            </div>
          </div>
        </div>
      </template>
    </div>
  </section>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Icon } from '@iconify/vue'
import { useI18n } from 'vue-i18n'
import echarts from '@/echarts/index.js'
import { analysisAiUsage } from '@/request/analysis.js'
import { useUiStore } from '@/store/ui.js'

const { t } = useI18n()
const uiStore = useUiStore()

const days = ref(15)
const loading = ref(true)
const data = ref(null)

const trendRef = ref(null)
const actionRef = ref(null)
const modelRef = ref(null)
const rootRef = ref(null)

let trendChart = null
let actionChart = null
let modelChart = null
let resizeObserver = null

const overview = computed(() => data.value?.overview || {
  totalTokens: 0,
  promptTokens: 0,
  completionTokens: 0,
  todayTokens: 0,
  todayRequests: 0,
  cacheHitCount: 0,
  cacheRate: 0,
  successRate: 0,
  avgLatencyMs: 0
})
const topUsers = computed(() => data.value?.topUsers || [])
const empty = computed(() => {
  if (!data.value) return !loading.value
  const value = data.value.overview
  return !value.totalTokens && !value.requestCount && !value.cacheHitCount
})

function compact(value) {
  const num = Number(value || 0)
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(num >= 10_000_000 ? 0 : 1)}M`
  if (num >= 1_000) return `${(num / 1_000).toFixed(num >= 10_000 ? 0 : 1)}K`
  return String(num)
}

function theme() {
  return {
    text: uiStore.dark ? '#E5EAF3' : '#303133',
    sub: uiStore.dark ? '#A3A6AD' : '#909399',
    split: uiStore.dark ? '#3A3A3C' : '#EBEEF5'
  }
}

function encode(value) {
  return echarts.format.encodeHTML(String(value ?? ''))
}

function actionLabel(action) {
  const key = `aiAction${String(action || '').replace(/(^|_)(\w)/g, (_, __, ch) => ch.toUpperCase())}`
  const label = t(key)
  return label === key ? action : label
}

function userPercent(user) {
  const max = Math.max(...topUsers.value.map(item => item.totalTokens), 1)
  return Math.max(2, Math.round((user.totalTokens / max) * 100))
}

function disposeCharts() {
  for (const chart of [trendChart, actionChart, modelChart]) {
    chart?.dispose()
  }
  trendChart = null
  actionChart = null
  modelChart = null
}

function renderTrend() {
  if (!trendRef.value || !data.value) return
  trendChart?.dispose()
  trendChart = echarts.init(trendRef.value)
  const { text, split } = theme()
  const rows = data.value.dailyTrend

  trendChart.setOption({
    color: ['#6366f1', '#22c55e', '#f59e0b'],
    tooltip: {
      trigger: 'axis',
      formatter: params => params
        .map(item => `${item.marker}${encode(item.seriesName)}: ${encode(compact(item.value))}`)
        .join('<br/>')
    },
    legend: { textStyle: { color: text }, top: 0, itemWidth: 10, itemHeight: 10 },
    grid: { left: 6, right: 6, top: 34, bottom: 4, containLabel: true },
    xAxis: {
      type: 'category',
      data: rows.map(row => row.day.slice(5)),
      axisLine: { lineStyle: { color: split } },
      axisLabel: { color: text, fontSize: 10 }
    },
    yAxis: [
      {
        type: 'value',
        axisLabel: { color: text, fontSize: 10, formatter: value => compact(value) },
        splitLine: { lineStyle: { color: split } }
      },
      {
        type: 'value',
        axisLabel: { color: text, fontSize: 10 },
        splitLine: { show: false }
      }
    ],
    series: [
      {
        name: t('aiPromptTokens'),
        type: 'bar',
        stack: 'tokens',
        barMaxWidth: 16,
        data: rows.map(row => row.promptTokens),
        itemStyle: { borderRadius: [3, 3, 0, 0] }
      },
      {
        name: t('aiCompletionTokens'),
        type: 'bar',
        stack: 'tokens',
        barMaxWidth: 16,
        data: rows.map(row => row.completionTokens),
        itemStyle: { borderRadius: [3, 3, 0, 0] }
      },
      {
        name: t('aiRequests'),
        type: 'line',
        yAxisIndex: 1,
        smooth: true,
        symbolSize: 5,
        data: rows.map(row => row.requestCount)
      }
    ]
  })
}

function renderAction() {
  if (!actionRef.value || !data.value) return
  actionChart?.dispose()
  actionChart = echarts.init(actionRef.value)
  const { text } = theme()
  const rows = data.value.byAction.filter(row => row.totalTokens > 0)

  actionChart.setOption({
    tooltip: {
      trigger: 'item',
      formatter: item => `${encode(item.name)}: ${encode(compact(item.value))} (${item.percent}%)`
    },
    legend: {
      orient: 'vertical',
      right: 4,
      top: 'center',
      textStyle: { color: text, fontSize: 11 },
      itemWidth: 10,
      itemHeight: 10
    },
    series: [
      {
        type: 'pie',
        radius: ['46%', '72%'],
        center: ['36%', '50%'],
        avoidLabelOverlap: true,
        label: { show: false },
        data: rows.map(row => ({
          name: encode(actionLabel(row.action)),
          value: row.totalTokens
        }))
      }
    ]
  })
}

function renderModel() {
  if (!modelRef.value || !data.value) return
  modelChart?.dispose()
  modelChart = echarts.init(modelRef.value)
  const { text, split } = theme()
  const rows = data.value.byModel.slice(0, 8).reverse()

  modelChart.setOption({
    grid: { left: 6, right: 6, top: 8, bottom: 4, containLabel: true },
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      formatter: params => {
        const name = encode(params[0]?.name || '')
        const lines = params.map(item => `${item.marker}${encode(item.seriesName)}: ${encode(compact(item.value))}`)
        return [name, ...lines].join('<br/>')
      }
    },
    legend: { textStyle: { color: text }, top: 0, itemWidth: 10, itemHeight: 10 },
    xAxis: {
      type: 'value',
      axisLabel: { color: text, fontSize: 10, formatter: value => compact(value) },
      splitLine: { lineStyle: { color: split } }
    },
    yAxis: {
      type: 'category',
      data: rows.map(row => encode(shortModel(row.model) || row.provider)),
      axisLabel: { color: text, fontSize: 10 },
      axisLine: { lineStyle: { color: split } }
    },
    series: [
      {
        name: t('aiPromptTokens'),
        type: 'bar',
        stack: 'tokens',
        barMaxWidth: 14,
        data: rows.map(row => row.promptTokens),
        itemStyle: { color: '#6366f1' }
      },
      {
        name: t('aiCompletionTokens'),
        type: 'bar',
        stack: 'tokens',
        barMaxWidth: 14,
        data: rows.map(row => row.completionTokens),
        itemStyle: { color: '#22c55e' }
      }
    ]
  })
}

function shortModel(model) {
  return String(model || '').replace(/^@cf\//, '')
}

function resizeAll() {
  trendChart?.resize()
  actionChart?.resize()
  modelChart?.resize()
}

async function render() {
  await nextTick()
  if (empty.value || !data.value) {
    disposeCharts()
    return
  }
  renderTrend()
  renderAction()
  renderModel()
}

async function load() {
  loading.value = true
  try {
    data.value = await analysisAiUsage(days.value)
  } catch (e) {
    data.value = null
    console.warn('load ai usage failed', e?.message || e)
  } finally {
    loading.value = false
    render()
  }
}

watch(days, () => {
  load()
})

watch(() => uiStore.dark, () => {
  render()
})

onMounted(() => {
  load()
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => resizeAll())
    if (rootRef.value) {
      resizeObserver.observe(rootRef.value)
    }
  }
})

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  resizeObserver = null
  disposeCharts()
})
</script>

<style scoped lang="scss">
.ai-usage {
  margin-top: 16px;
  padding: 14px 16px;
  border: 1px solid var(--light-border-color);
  border-radius: 12px;
  background: var(--el-bg-color);
}

.ai-usage-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}

.ai-usage-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 14px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}

.ai-kpi {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;

  @media (max-width: 900px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.ai-kpi-item {
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--el-fill-color-lighter);
}

.ai-kpi-label {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.ai-kpi-value {
  margin-top: 4px;
  font-size: 22px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}

.ai-kpi-sub {
  margin-top: 2px;
  font-size: 11.5px;
  color: var(--el-text-color-secondary);
}

.ai-charts {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
  margin-top: 12px;

  @media (max-width: 900px) {
    grid-template-columns: 1fr;
  }
}

.ai-chart-card {
  border: 1px solid var(--light-border-color);
  border-radius: 10px;
  padding: 10px;
  min-width: 0;
}

.ai-chart-title {
  font-size: 12.5px;
  color: var(--el-text-color-secondary);
  margin-bottom: 4px;
}

.ai-chart {
  height: 220px;
  width: 100%;
}

.ai-chart-empty {
  height: 220px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--el-text-color-secondary);
  font-size: 12px;
}

.ai-users {
  max-height: 220px;
  overflow: auto;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 2px 2px 0;
}

.ai-user-top {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  font-size: 12px;
}

.ai-user-email {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--el-text-color-primary);
}

.ai-user-token {
  color: var(--el-text-color-secondary);
  flex-shrink: 0;
}

.ai-user-bar {
  margin-top: 3px;
  height: 6px;
  border-radius: 999px;
  background: var(--el-fill-color-light);
  overflow: hidden;

  span {
    display: block;
    height: 100%;
    border-radius: 999px;
    background: linear-gradient(90deg, #6366f1, #8b5cf6);
  }
}

.ai-user-sub {
  margin-top: 2px;
  font-size: 11px;
  color: var(--el-text-color-secondary);
}

.ai-empty {
  padding: 12px 0;
}

.ai-empty-hint {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
</style>
