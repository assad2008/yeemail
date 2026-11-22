import { describe, it, expect } from 'vitest';
import { chunkForBind, inListChunkSize, insertRowsChunkSize } from '../src/lib/d1-limit.js';

describe('D1 绑定参数分片', () => {
	it('IN 列表按剩余参数预算切片', () => {
		const chunks = chunkForBind(Array.from({ length: 200 }, (_, i) => i), 1, 1);
		expect(Math.max(...chunks.map(c => c.length)) + 1).toBeLessThanOrEqual(90);
		expect(chunks.flat().length).toBe(200);
	});

	it('多行 INSERT 按列数反算每批行数', () => {
		expect(insertRowsChunkSize(5) * 5).toBeLessThanOrEqual(90);
		expect(insertRowsChunkSize(3) * 3).toBeLessThanOrEqual(90);
	});

	it('保留 SET 参数名额', () => {
		expect(inListChunkSize(2) + 2).toBeLessThanOrEqual(90);
	});

	it('空数组不产生批次', () => {
		expect(chunkForBind([])).toEqual([]);
	});
});
