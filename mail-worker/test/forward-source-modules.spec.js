import { describe, expect, it } from 'vitest';

// 冒烟测试：这些模块在 import 阶段就会解析依赖图，
// 循环依赖或路径写错会直接在这里炸掉，比等到线上发现便宜得多。
describe('forward source modules', () => {
	it('loads the service without import errors', async () => {
		const mod = await import('../src/service/forward-source-service.js');
		expect(typeof mod.default.list).toBe('function');
		expect(typeof mod.default.create).toBe('function');
		expect(typeof mod.default.afterReceive).toBe('function');
		expect(typeof mod.default.attachAutoLabel).toBe('function');
	});

	it('loads the entity and const definitions', async () => {
		const { default: forwardSource } = await import('../src/entity/forward-source.js');
		expect(forwardSource.sourceId.name).toBe('source_id');
		expect(forwardSource.receiveEmail.name).toBe('receive_email');

		const constMod = await import('../src/const/entity-const.js');
		expect(constMod.accountConst.kind.FORWARD).toBe(1);
		expect(constMod.forwardSourceConst.status.PENDING).toBe('pending');
		expect(constMod.forwardSourceConst.strictMatch.OPEN).toBe(1);
	});

	it('loads the receive pipeline', async () => {
		const mod = await import('../src/email/email.js');
		expect(typeof mod.email).toBe('function');
	});
});
