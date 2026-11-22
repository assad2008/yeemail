import { defineWorkersConfig } from '@cloudflare/vitest-pool-workers/config';

// 纯函数单测走 vitest.config.js（node 环境）；
// 这里只跑依赖 D1/KV 的收信管道集成测试，单独一条命令：
//   npx vitest run --config vitest.workers.config.js
export default defineWorkersConfig({
	test: {
		include: ['test-integration/**/*.spec.js'],
		poolOptions: {
			workers: {
				singleWorker: true,
				// 收信流程是跨请求的连续场景：关掉每个用例的存储隔离，让夹具在用例之间保留。
				isolatedStorage: false,
				wrangler: { configPath: './wrangler-vitest.toml' },
				miniflare: {
					d1Databases: ['db'],
					kvNamespaces: ['kv'],
					bindings: {
						jwt_secret: 'integration-test-secret',
						admin: 'admin@example.com',
						password: ''
					}
				}
			}
		}
	}
});
