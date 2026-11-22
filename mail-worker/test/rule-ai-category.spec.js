import { describe, it, expect } from 'vitest';
import ruleUtils from '../src/utils/rule-utils.js';

function rule(conditions, actions = [{ type: 'archive' }]) {
	return ruleUtils.normalizeRule({
		name: 'ai rule',
		enabled: 1,
		matchType: 'all',
		conditions,
		actions,
		stop: 0,
		sort: 0
	});
}

describe('AI 分类规则', () => {
	it('只接受白名单分类并强制 equals', () => {
		const normalized = rule([{ field: 'aiCategory', op: 'contains', value: 'billing' }]);
		expect(normalized.conditions[0].op).toBe('equals');
		expect(normalized.conditions[0].value).toBe('billing');
	});

	it('非法分类在保存时拒绝', () => {
		expect(() => rule([{ field: 'aiCategory', value: 'union select' }])).toThrow();
	});

	it('分类命中时产出归档动作', () => {
		const normalized = rule([{ field: 'aiCategory', value: 'promo' }]);
		const result = ruleUtils.evaluateRules([normalized], {
			from: '', fromName: '', to: [], subject: '', text: '', headers: {},
			aiCategory: 'promo'
		});
		expect(result.archive).toBe(true);
		expect(result.delete).toBe(false);
		expect(result.forward).toEqual([]);
	});

	it('不同分类不匹配，* 匹配任意分类', () => {
		const promoRule = rule([{ field: 'aiCategory', value: 'promo' }]);
		const anyRule = rule([{ field: 'aiCategory', value: '*' }]);
		const context = {
			from: '', fromName: '', to: [], subject: '', text: '', headers: {},
			aiCategory: 'billing'
		};
		expect(ruleUtils.evaluateRules([promoRule], context).archive).toBe(false);
		expect(ruleUtils.evaluateRules([anyRule], context).archive).toBe(true);
	});

	it('普通字段规则不受 aiCategory 影响', () => {
		const normalized = rule([{ field: 'subject', op: 'contains', value: '发票' }]);
		const context = {
			from: '', fromName: '', to: [], subject: '本月发票', text: '', headers: {}
		};
		expect(ruleUtils.matchRule(normalized, context)).toBe(true);
	});
});
