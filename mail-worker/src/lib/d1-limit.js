// Cloudflare D1 单条 SQL 最多允许 100 个绑定参数
// （https://developers.cloudflare.com/d1/platform/limits/），超过会直接报错。
// 这里统一留出安全余量，避免批量语句在临界值附近把整个请求打成 500。
export const D1_SAFE_BIND_PARAMS = 90;

// IN (?, ?, ...) 列表：返回单批最多能放多少个元素。
export function inListChunkSize(fixedParams = 0) {
	return Math.max(1, D1_SAFE_BIND_PARAMS - fixedParams);
}

// 多行 INSERT：返回每批最多多少行（columnCount 为每行绑定的列数）。
export function insertRowsChunkSize(columnCount, fixedParams = 0) {
	return Math.max(1, Math.floor((D1_SAFE_BIND_PARAMS - fixedParams) / Math.max(1, columnCount)));
}

// 按绑定参数上限把数组切成若干批；空数组返回空列表。
export function chunkForBind(list, paramsPerItem = 1, fixedParams = 0) {
	const items = Array.isArray(list) ? list : [];
	const size = Math.max(1, Math.floor((D1_SAFE_BIND_PARAMS - fixedParams) / Math.max(1, paramsPerItem)));
	const chunks = [];

	for (let i = 0; i < items.length; i += size) {
		chunks.push(items.slice(i, i + size));
	}

	return chunks;
}

export default { D1_SAFE_BIND_PARAMS, inListChunkSize, insertRowsChunkSize, chunkForBind };
