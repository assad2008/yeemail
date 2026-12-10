const encoder = new TextEncoder();

// PBKDF2 参数：迭代次数写进哈希串，未来提高强度时旧哈希仍可验证并自动升级。
const PBKDF2_ITERATIONS = 100000;
const PBKDF2_HASH_PREFIX = 'pbkdf2$';
const PBKDF2_KEY_BYTES = 32;

function toBase64(bytes) {
	let binary = '';
	for (let i = 0; i < bytes.length; i += 0x8000) {
		binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
	}
	return btoa(binary);
}

// 定长比较，避免按字符提前返回暴露哈希前缀。
export function timingSafeEqual(a, b) {
	const left = encoder.encode(String(a ?? ''));
	const right = encoder.encode(String(b ?? ''));

	if (left.length !== right.length) {
		return false;
	}

	let diff = 0;
	for (let i = 0; i < left.length; i++) {
		diff |= left[i] ^ right[i];
	}

	return diff === 0;
}

async function derivePbkdf2(password, salt, iterations) {
	const key = await crypto.subtle.importKey(
		'raw',
		encoder.encode(password),
		'PBKDF2',
		false,
		['deriveBits']
	);

	const bits = await crypto.subtle.deriveBits({
		name: 'PBKDF2',
		salt: encoder.encode(salt),
		iterations,
		hash: 'SHA-256'
	}, key, PBKDF2_KEY_BYTES * 8);

	return toBase64(new Uint8Array(bits));
}

// 旧版单次 SHA-256(salt + password)，仅用于验证历史数据。
async function legacySha256(password, salt) {
	const hashBuffer = await crypto.subtle.digest('SHA-256', encoder.encode(salt + password));
	return toBase64(new Uint8Array(hashBuffer));
}

const saltHashUtils = {

	generateSalt(length = 16) {
		const array = new Uint8Array(length);
		crypto.getRandomValues(array);
		return btoa(String.fromCharCode(...array));
	},

	async hashPassword(password) {
		const salt = this.generateSalt();
		const hash = await this.genHashPassword(password, salt);
		return { salt, hash };
	},

	async genHashPassword(password, salt, iterations = PBKDF2_ITERATIONS) {
		const derived = await derivePbkdf2(password, salt, iterations);
		return `${PBKDF2_HASH_PREFIX}${iterations}$${derived}`;
	},

	// 旧格式或迭代次数不足时需要重算。
	needsRehash(storedHash) {
		if (typeof storedHash !== 'string' || !storedHash.startsWith(PBKDF2_HASH_PREFIX)) {
			return true;
		}

		const iterations = Number(storedHash.split('$')[1]);
		return !Number.isFinite(iterations) || iterations < PBKDF2_ITERATIONS;
	},

	async verifyPassword(inputPassword, salt, storedHash) {
		if (typeof storedHash !== 'string' || !storedHash) {
			return false;
		}

		if (storedHash.startsWith(PBKDF2_HASH_PREFIX)) {
			const [prefix, iterationText, derived] = storedHash.split('$');
			const iterations = Number(iterationText);

			if (!derived || !Number.isFinite(iterations) || iterations <= 0) {
				return false;
			}

			const computed = await derivePbkdf2(inputPassword, salt, iterations);
			return timingSafeEqual(computed, derived);
		}

		const legacy = await legacySha256(inputPassword, salt);
		return timingSafeEqual(legacy, storedHash);
	},

	// 初始随机密码用于 OAuth 建号/批量导入；用加密随机源并提高到 16 位。
	genRandomPwd(length = 16) {
		const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*';
		const bytes = new Uint8Array(length);
		crypto.getRandomValues(bytes);

		let result = '';
		for (let i = 0; i < length; i++) {
			result += chars.charAt(bytes[i] % chars.length);
		}

		return result;
	}
};

export default saltHashUtils;
