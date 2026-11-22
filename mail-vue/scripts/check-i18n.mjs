#!/usr/bin/env node
/**
 * 校验 src/i18n/*.js 里的每一条文案都能被 vue-i18n 的消息编译器解析。
 *
 * 背景：vue-i18n 的文案不是纯文本，`@`（linked message）、`|`（复数分隔）、`{}`（插值）
 * 都有语法含义。写错时构建完全不会报错，只在浏览器里抛
 * `SyntaxError: 10`（INVALID_LINKED_FORMAT）之类的运行时错误，可能导致整页白屏。
 * 例如 `'abc@qq.com'` 必须写成 `"abc{'@'}qq.com"`。
 *
 * 用法（在 mail-vue 目录下）：
 *   node scripts/check-i18n.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(scriptDir, '..');
const require = createRequire(import.meta.url);

// pnpm 的 isolate 布局下 @intlify/message-compiler 不会出现在顶层 node_modules，
// 直接从 .pnpm 里找最新的一份即可（它只是 vue-i18n 的传递依赖，仅开发期使用）。
function resolveCompiler() {
	const pnpmDir = path.join(root, 'node_modules', '.pnpm');
	const candidates = fs.readdirSync(pnpmDir)
		.filter(name => name.startsWith('@intlify+message-compiler@'))
		.map(name => path.join(pnpmDir, name, 'node_modules', '@intlify', 'message-compiler', 'dist', 'message-compiler.cjs'))
		.filter(file => fs.existsSync(file));

	if (candidates.length === 0) {
		throw new Error('未找到 @intlify/message-compiler，请先在 mail-vue 下执行安装依赖');
	}
	return require(candidates.sort().at(-1));
}

function flatten(value, prefix = '', out = []) {
	for (const [key, item] of Object.entries(value)) {
		const name = prefix ? `${prefix}.${key}` : key;
		if (item && typeof item === 'object') {
			flatten(item, name, out);
		} else {
			out.push([name, String(item)]);
		}
	}
	return out;
}

const { baseCompile } = resolveCompiler();

const locales = ['zh', 'en'];
let failed = 0;
let total = 0;

for (const locale of locales) {
	const file = path.join(root, 'src', 'i18n', `${locale}.js`);
	const mod = await import(pathToFileURL(file).href);
	const messages = flatten(mod.default || {});
	const bad = [];

	for (const [key, message] of messages) {
		total++;
		const errors = [];
		try {
			baseCompile(message, {
				mode: 'arrow',
				onError: error => errors.push(error)
			});
		} catch (error) {
			errors.push(error);
		}
		if (errors.length > 0) {
			bad.push({ key, message, code: errors[0]?.code, detail: errors[0]?.message });
		}
	}

	if (bad.length > 0) {
		failed += bad.length;
		console.error(`\n[${locale}] ${bad.length} 条文案无法解析：`);
		for (const item of bad) {
			console.error(`  - ${item.key} (code ${item.code}): ${item.message}`);
			if (item.detail) console.error(`    ${item.detail}`);
		}
	} else {
		console.log(`[${locale}] ${messages.length} 条文案全部通过`);
	}
}

if (failed > 0) {
	console.error(`\n共 ${failed}/${total} 条文案存在语法问题：@ | { } 等字符需要转义，例如 {'@'}。`);
	process.exit(1);
}

console.log(`\n全部 ${total} 条文案解析通过。`);
