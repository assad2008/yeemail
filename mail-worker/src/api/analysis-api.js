import app from '../hono/hono';
import analysisService from '../service/analysis-service';
import result from '../model/result';

app.get('/analysis/echarts', async (c) => {
	const data = await analysisService.echarts(c, c.req.query());
	return c.json(result.ok(data));
})

// AI 用量与效能：独立接口，支持 7/15/30 天窗口。
app.get('/analysis/aiUsage', async (c) => {
	const data = await analysisService.aiUsage(c, c.req.query());
	return c.json(result.ok(data));
})
