import verifyUtils from './verify-utils';

const FIELDS = new Set(['from', 'fromName', 'to', 'subject', 'text', 'header', 'aiCategory']);
const OPS = new Set(['contains', 'equals', 'startsWith', 'endsWith', 'exists']);
const ACTIONS = new Set(['forward', 'delete', 'markRead', 'archive']);
const AI_CATEGORIES = new Set(['security', 'billing', 'notification', 'personal', 'promo', 'spam']);
const MAX_CONDITIONS = 10;
const MAX_ACTIONS = 10;
const MAX_FORWARD = 5;

function text(value, maxLength = 500) {
	return String(value ?? '').trim().slice(0, maxLength);
}

function normalizeCondition(input) {
	const field = FIELDS.has(input?.field) ? input.field : 'subject';
	const op = OPS.has(input?.op) ? input.op : 'contains';
	const condition = {
		field,
		op,
		value: text(input?.value)
	};

	// AI 分类是枚举匹配，只允许 equals + 固定值（或 * 表示任意分类）。
	if (field === 'aiCategory') {
		const value = String(input?.value || '*').trim().toLowerCase();
		if (value !== '*' && !AI_CATEGORIES.has(value)) {
			throw new Error('invalid ai category');
		}
		condition.op = 'equals';
		condition.value = value;
		return condition;
	}

	if (field === 'header') {
		condition.headerName = text(input?.headerName, 100).toLowerCase();
		if (!condition.headerName) {
			throw new Error('invalid header name');
		}
		if (op === 'exists') {
			condition.value = '';
		}
	}

	if (op !== 'exists' && !condition.value) {
		throw new Error('empty condition value');
	}

	return condition;
}

function normalizeAction(input) {
	const type = ACTIONS.has(input?.type) ? input.type : '';
	if (!type) {
		throw new Error('invalid action');
	}

	if (type === 'forward') {
		const value = text(input?.value, 320);
		if (!verifyUtils.isEmail(value)) {
			throw new Error('invalid forward address');
		}
		return { type, value };
	}

	return { type };
}

const ruleUtils = {

	normalizeRule(input) {
		const conditions = Array.isArray(input?.conditions)
			? input.conditions.slice(0, MAX_CONDITIONS).map(normalizeCondition)
			: [];
		const actions = Array.isArray(input?.actions)
			? input.actions.slice(0, MAX_ACTIONS).map(normalizeAction)
			: [];

		if (conditions.length === 0) {
			throw new Error('empty conditions');
		}
		if (actions.length === 0) {
			throw new Error('empty actions');
		}

		const forwardCount = actions.filter(action => action.type === 'forward').length;
		if (forwardCount > MAX_FORWARD) {
			throw new Error('too many forward actions');
		}

		return {
			name: text(input?.name, 60),
			enabled: Number(input?.enabled) === 0 ? 0 : 1,
			matchType: input?.matchType === 'any' ? 'any' : 'all',
			conditions,
			actions,
			stop: Number(input?.stop) === 1 ? 1 : 0,
			sort: Number(input?.sort) || 0
		};
	},

	buildContext(parsedEmail, headers) {
		const addresses = [
			...(parsedEmail?.to || []),
			...(parsedEmail?.cc || []),
			...(parsedEmail?.bcc || [])
		]
			.map(item => String(item?.address ?? item ?? '').trim().toLowerCase())
			.filter(Boolean);

		const normalizedHeaders = {};
		for (const [key, value] of Object.entries(headers || {})) {
			normalizedHeaders[String(key).toLowerCase()] = String(value ?? '').toLowerCase();
		}

		return {
			from: String(parsedEmail?.from?.address || '').trim().toLowerCase(),
			fromName: String(parsedEmail?.from?.name || '').trim().toLowerCase(),
			to: addresses,
			subject: String(parsedEmail?.subject || '').toLowerCase(),
			text: String(parsedEmail?.text || parsedEmail?.html || '').toLowerCase().slice(0, 200000),
			headers: normalizedHeaders
		};
	},

	// 自动回复/退信类邮件不再触发规则，避免转发环。
	isAutoSubmitted(headers) {
		const value = String(headers?.['auto-submitted'] || '').trim().toLowerCase();
		return Boolean(value && value !== 'no');
	},

	matchRule(rule, context) {
		const conditions = Array.isArray(rule?.conditions) ? rule.conditions : [];
		if (conditions.length === 0) {
			return false;
		}

		const matched = conditions.map(condition => this.matchCondition(condition, context));
		return rule.matchType === 'any' ? matched.some(Boolean) : matched.every(Boolean);
	},

	matchCondition(condition, context) {
		if (condition.field === 'aiCategory') {
			const actual = String(context.aiCategory || '').toLowerCase();
			const expected = String(condition.value || '').toLowerCase();
			return Boolean(actual) && (expected === '*' || actual === expected);
		}

		const raw = condition.field === 'header'
			? (context.headers?.[condition.headerName] || '')
			: (condition.field === 'to' ? context.to : context[condition.field]);

		if (condition.op === 'exists') {
			return Array.isArray(raw) ? raw.length > 0 : Boolean(String(raw || ''));
		}

		const needle = String(condition.value || '').toLowerCase();
		if (!needle) {
			return false;
		}

		if (Array.isArray(raw)) {
			return raw.some(item => this.compare(String(item || '').toLowerCase(), needle, condition.op));
		}

		return this.compare(String(raw || '').toLowerCase(), needle, condition.op);
	},

	compare(value, needle, op) {
		if (op === 'equals') {
			return value === needle;
		}
		if (op === 'startsWith') {
			return value.startsWith(needle);
		}
		if (op === 'endsWith') {
			return value.endsWith(needle);
		}
		return value.includes(needle);
	},

	// 按 sort/ruleId 顺序执行；stop 命中后不再继续。
	evaluateRules(rules, context) {
		const result = {
			matchedRuleIds: [],
			forward: [],
			delete: false,
			markRead: false,
			archive: false
		};
		const forwardSet = new Set();

		for (const rule of rules || []) {
			if (Number(rule.enabled) === 0) {
				continue;
			}
			if (!this.matchRule(rule, context)) {
				continue;
			}

			result.matchedRuleIds.push(rule.ruleId);

			for (const action of rule.actions || []) {
				if (action.type === 'delete') {
					result.delete = true;
				} else if (action.type === 'markRead') {
					result.markRead = true;
				} else if (action.type === 'archive') {
					result.archive = true;
				} else if (action.type === 'forward') {
					const address = String(action.value || '').trim().toLowerCase();
					if (address && !forwardSet.has(address)) {
						forwardSet.add(address);
						result.forward.push(address);
					}
				}
			}

			if (Number(rule.stop) === 1) {
				break;
			}
		}

		return result;
	}
};

export default ruleUtils;
