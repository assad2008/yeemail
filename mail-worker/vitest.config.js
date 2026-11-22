import { defineConfig } from 'vitest/config';

// 目前只有纯函数单测，用 Node 环境即可；
// 将来要跑 Worker 集成测试时，再单独加一份去掉 assets/build 的测试用 wrangler 配置。
export default defineConfig({
	test: {
		include: ['test/**/*.spec.js'],
		environment: 'node',
	},
});
