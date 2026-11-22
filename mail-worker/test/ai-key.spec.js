import { describe, it, expect } from 'vitest';
import { generatePlaintext, hashKey, extractKey } from '../src/service/ai/ai-key-service.js';

describe('Scoped API Key', () => {
	it('明文格式：cmk_ 前缀 + 小写十六进制', () => {
		const key = generatePlaintext();
		expect(key.startsWith('cmk_')).toBe(true);
		expect(key.slice(4)).toMatch(/^[0-9a-f]{48}$/);
	});

	it('每次生成都不同', () => {
		expect(generatePlaintext()).not.toBe(generatePlaintext());
	});

	it('哈希稳定且为 64 位十六进制', async () => {
		const key = 'cmk_test';
		const first = await hashKey(key);
		const second = await hashKey(key);
		expect(first).toBe(second);
		expect(first).toMatch(/^[0-9a-f]{64}$/);
		expect(await hashKey('cmk_other')).not.toBe(first);
	});

	it('支持 x-api-key 与 Bearer 两种头', () => {
		expect(extractKey({ 'x-api-key': 'cmk_a' })).toBe('cmk_a');
		expect(extractKey({ authorization: 'Bearer cmk_b' })).toBe('cmk_b');
		expect(extractKey({ authorization: 'cmk_c' })).toBe('');
		expect(extractKey({})).toBe('');
	});
});
