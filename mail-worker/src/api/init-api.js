import app from '../hono/hono';
import { dbInit } from '../init/init';

// 密钥走请求头 x-init-secret，避免出现在 URL 与访问日志里。
app.get('/init', (c) => {
	return dbInit.init(c);
})
