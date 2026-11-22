import app from '../hono/hono';
import aiKeyService from '../service/ai/ai-key-service';
import aiSemanticService from '../service/ai/ai-semantic-service';
import settingService from '../service/setting-service';

// 极简 MCP Server（Streamable HTTP）：POST /api/mcp，JSON-RPC 2.0。
// 鉴权只认 Scoped Key，不认 JWT，所以 /mcp 在 security.js 里被排除。
const SERVER_INFO = { name: 'cloud-mail', version: '1.0.0' };

const TOOLS = [
	{
		name: 'search_emails',
		description: 'Search the mailbox. Uses semantic search when Vectorize is configured, otherwise keyword search.',
		inputSchema: {
			type: 'object',
			properties: {
				query: { type: 'string', description: 'Natural language or keywords' },
				limit: { type: 'number', description: 'Max results (1-20)', minimum: 1, maximum: 20 }
			},
			required: ['query']
		}
	},
	{
		name: 'get_email',
		description: 'Read one email by id, including AI summary/category when available.',
		inputSchema: {
			type: 'object',
			properties: {
				emailId: { type: 'number', description: 'Email id' }
			},
			required: ['emailId']
		}
	},
	{
		name: 'list_recent',
		description: 'List the most recent received emails.',
		inputSchema: {
			type: 'object',
			properties: {
				limit: { type: 'number', description: 'Max results (1-20)', minimum: 1, maximum: 20 }
			}
		}
	}
];

function rpcResult(id, result) {
	return { jsonrpc: '2.0', id: id ?? null, result };
}

function rpcError(id, code, message) {
	return { jsonrpc: '2.0', id: id ?? null, error: { code, message } };
}

function textContent(payload) {
	return { content: [{ type: 'text', text: JSON.stringify(payload) }] };
}

function limitOf(value, fallback = 8) {
	const num = Number(value);
	return Number.isFinite(num) ? Math.min(Math.max(Math.trunc(num), 1), 20) : fallback;
}

async function searchEmails(c, userId, args) {
	const query = String(args?.query || '').trim().slice(0, 300);
	if (!query) {
		throw new Error('query is required');
	}
	const limit = limitOf(args?.limit, 8);

	let setting = null;
	try {
		setting = await settingService.query(c);
	} catch {
		setting = null;
	}

	if (aiSemanticService.isEnabled(setting, c.env)) {
		const data = await aiSemanticService.search(c, { userId, query, topK: limit });
		return data.results;
	}

	const pattern = `%${query}%`;
	const { results } = await c.env.db.prepare(`
		SELECT e.email_id, e.subject, e.name, e.send_email, e.create_time, a.summary, a.category
		FROM email AS e
		LEFT JOIN email_ai AS a ON a.email_id = e.email_id
		WHERE e.user_id = ?1 AND e.is_del = 0
		  AND (e.subject LIKE ?2 OR e.text LIKE ?2 OR e.send_email LIKE ?2)
		ORDER BY e.email_id DESC
		LIMIT ?3
	`).bind(userId, pattern, limit).all();

	return (results || []).map(row => ({
		emailId: Number(row.email_id),
		subject: row.subject || '',
		name: row.name || '',
		sendEmail: row.send_email || '',
		createTime: row.create_time || '',
		summary: row.summary || '',
		category: row.category || ''
	}));
}

async function getEmail(c, userId, args) {
	const emailId = Number(args?.emailId);
	if (!Number.isInteger(emailId) || emailId <= 0) {
		throw new Error('emailId is required');
	}

	const row = await c.env.db.prepare(`
		SELECT email_id, subject, name, send_email, to_email, create_time, text, content
		FROM email
		WHERE email_id = ?1 AND user_id = ?2 AND is_del = 0
		LIMIT 1
	`).bind(emailId, userId).first();

	if (!row) {
		throw new Error('email not found');
	}

	const ai = await c.env.db.prepare(
		`SELECT summary, category, priority, phishing_risk, phishing_reason
		 FROM email_ai WHERE email_id = ?1 AND user_id = ?2 LIMIT 1`
	).bind(emailId, userId).first();

	return {
		emailId: Number(row.email_id),
		subject: row.subject || '',
		from: row.name ? `${row.name} <${row.send_email}>` : (row.send_email || ''),
		to: row.to_email || '',
		createTime: row.create_time || '',
		text: String(row.text || row.content || '').slice(0, 4000),
		ai: ai
			? {
				summary: ai.summary || '',
				category: ai.category || '',
				priority: ai.priority || '',
				phishingRisk: ai.phishing_risk || 'safe',
				phishingReason: ai.phishing_reason || ''
			}
			: null
	};
}

async function listRecent(c, userId, args) {
	const limit = limitOf(args?.limit, 10);
	const { results } = await c.env.db.prepare(`
		SELECT e.email_id, e.subject, e.name, e.send_email, e.create_time, e.unread, a.summary, a.category
		FROM email AS e
		LEFT JOIN email_ai AS a ON a.email_id = e.email_id
		WHERE e.user_id = ?1 AND e.type = 0 AND e.is_del = 0
		ORDER BY e.email_id DESC
		LIMIT ?2
	`).bind(userId, limit).all();

	return (results || []).map(row => ({
		emailId: Number(row.email_id),
		subject: row.subject || '',
		name: row.name || '',
		sendEmail: row.send_email || '',
		createTime: row.create_time || '',
		unread: Number(row.unread || 0) === 0,
		summary: row.summary || '',
		category: row.category || ''
	}));
}

async function callTool(c, userId, params) {
	const name = String(params?.name || '');
	const args = params?.arguments || {};

	try {
		if (name === 'search_emails') {
			return textContent({ items: await searchEmails(c, userId, args) });
		}
		if (name === 'get_email') {
			return textContent(await getEmail(c, userId, args));
		}
		if (name === 'list_recent') {
			return textContent({ items: await listRecent(c, userId, args) });
		}
		return { content: [{ type: 'text', text: `Unknown tool: ${name}` }], isError: true };
	} catch (error) {
		return { content: [{ type: 'text', text: `Error: ${error?.message || error}` }], isError: true };
	}
}

app.post('/mcp', async (c) => {
	const auth = await aiKeyService.authenticate(c);
	if (!auth) {
		return c.json(rpcError(null, -32001, 'Unauthorized'), 401);
	}

	const body = await c.req.json().catch(() => null);
	if (!body || body.jsonrpc !== '2.0' || !body.method) {
		return c.json(rpcError(body?.id, -32600, 'Invalid Request'), 400);
	}

	const { id, method, params } = body;

	// 通知类消息不需要响应。
	if (id == null && String(method).startsWith('notifications/')) {
		return c.body(null, 202);
	}

	if (method === 'initialize') {
		return c.json(rpcResult(id, {
			protocolVersion: params?.protocolVersion || '2025-03-26',
			capabilities: { tools: {} },
			serverInfo: SERVER_INFO
		}));
	}

	if (method === 'ping') {
		return c.json(rpcResult(id, {}));
	}

	if (method === 'tools/list') {
		return c.json(rpcResult(id, { tools: TOOLS }));
	}

	if (method === 'tools/call') {
		return c.json(rpcResult(id, await callTool(c, auth.userId, params)));
	}

	return c.json(rpcError(id, -32601, 'Method not found'), 404);
});

app.get('/mcp', async (c) => {
	return c.json(rpcError(null, -32000, 'Use POST for MCP'), 405);
});

export default app;
