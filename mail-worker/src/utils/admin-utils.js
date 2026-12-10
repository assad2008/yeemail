// 超管身份目前靠邮箱字符串判定（security.js、user-service、setting-api 都用 === c.env.admin）。
// 因此任何「创建账号」的入口都必须拒绝这个地址：一旦 initAdmin 因为没配 password 而跳过建号，
// 第一个注册该地址的人就会直接拿到超管权限。
export function isAdminEmail(env, email) {
	const admin = String(env?.admin || '').trim().toLowerCase();
	const target = String(email || '').trim().toLowerCase();

	return !!admin && admin === target;
}

export default { isAdminEmail };
