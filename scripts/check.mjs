import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function readJson(file) {
  return JSON.parse(readFileSync(join(root, file), 'utf8'));
}

const manifest = readJson('manifest.json');
const pkg = readJson('package.json');

// 1. JS 语法
const jsFiles = ['background.js', 'content.js', 'history.js', 'popup.js'];
for (const file of jsFiles) {
  execFileSync(process.execPath, ['--check', join(root, file)], { stdio: 'inherit' });
}

// 2. Manifest 基本字段
if (manifest.manifest_version !== 3) {
  throw new Error('manifest_version 必须是 3');
}

// 3. Manifest 引用的文件必须存在
const required = new Set();
required.add(manifest.background?.service_worker);
required.add(manifest.action?.default_popup);
for (const path of Object.values(manifest.icons ?? {})) required.add(path);
for (const entry of manifest.content_scripts ?? []) {
  for (const path of entry.js ?? []) required.add(path);
  for (const path of entry.css ?? []) required.add(path);
}
required.delete(undefined);

const missing = [...required].filter(path => !existsSync(join(root, path)));
if (missing.length > 0) {
  throw new Error('manifest 引用了不存在的文件：\n  ' + missing.join('\n  '));
}

// 4. 版本号一致
if (manifest.version !== pkg.version) {
  throw new Error(`版本号不一致：manifest.json = ${manifest.version}, package.json = ${pkg.version}`);
}

console.log(`OK — ${manifest.name} v${manifest.version}`);
console.log(`  JS: ${jsFiles.length} 个文件语法通过`);
console.log(`  manifest 资源: ${required.size} 个文件存在`);
