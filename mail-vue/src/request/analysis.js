import http from '@/axios/index.js'

export function analysisEcharts(timeZone) {
    return http.get('/analysis/echarts',{params: {timeZone}});
}

export function analysisAiUsage(days) {
    return http.get('/analysis/aiUsage', {params: {days}, noMsg: true});
}