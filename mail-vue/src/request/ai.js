import http from '@/axios/index.js';

export function aiMeta(emailIds = []) {
	return http.get('/ai/meta', {
		params: { emailIds: emailIds.join(',') },
		noMsg: true
	});
}

export function aiSummarize(payload) {
	return http.post('/ai/summarize', payload, { noMsg: true });
}

export function aiTranslate(payload) {
	return http.post('/ai/translate', payload, { noMsg: true });
}

export function aiSmartReplies(payload) {
	return http.post('/ai/smartReplies', payload, { noMsg: true });
}

export function aiParseSearch(payload) {
	return http.post('/ai/parseSearch', payload, { noMsg: true });
}

export function aiPreSendCheck(payload) {
	return http.post('/ai/preSendCheck', payload, { noMsg: true });
}

export function aiDigest() {
	return http.get('/ai/digest', { noMsg: true });
}

export function aiSemanticSearch(payload) {
	return http.post('/ai/semanticSearch', payload, { noMsg: true });
}

export function aiKeys() {
	return http.get('/ai/keys', { noMsg: true });
}

export function aiCreateKey(payload) {
	return http.post('/ai/keys', payload, { noMsg: true });
}

export function aiRevokeKey(keyId) {
	return http.delete('/ai/keys', { params: { keyId }, noMsg: true });
}
