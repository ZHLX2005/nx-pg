#!/usr/bin/env node
// 发布前闸门：面板静态资源必须和包一起发出去，而且必须是能解析的合法 JS。
//
// 为什么要有这道闸门：
//   发布包被装到别人机器上后，浏览器报「Uncaught SyntaxError: Unexpected token '{'」，
//   来源是主脚本 index-*.js。查下来发布 tarball 里文件其实是齐的、语法也合法，
//   说明问题出在「别人机器上拿到的响应体不对」——但那类问题很难远程复现，
//   所以至少要把「包没带全 / 带出来的文件本身是坏的」这两种可能堵死，
//   以后再遇到同类报告，第一步就能排除分发问题。
//
// 用法：
//   node scripts/check-dist.mjs [--dir <public 目录>] [--quiet]
// 退出码：0 = 通过；1 = 有问题（发布应当中止）。
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}
const QUIET = process.argv.includes('--quiet');
const PUBLIC_DIR = resolve(arg('--dir', join(ROOT, 'dist', 'web', 'public')));

const problems = [];
const notes = [];
function fail(msg) {
  problems.push(msg);
}
function note(msg) {
  notes.push(msg);
}

/** 递归列出目录下的文件（相对路径，'/' 分隔）。 */
function listFiles(dir, base = dir) {
  const out = [];
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return out;
  }
  for (const name of entries) {
    const abs = join(dir, name);
    const st = statSync(abs);
    if (st.isDirectory()) out.push(...listFiles(abs, base));
    else out.push(relative(base, abs).split('\\').join('/'));
  }
  return out;
}

/** 用 node --check 验语法（ESM：临时拷成 .mjs 再查）。 */
function checkSyntax(file) {
  const tmp = mkdtempSync(join(tmpdir(), 'nx-pg-check-'));
  const copy = join(tmp, basename(file).replace(/[^A-Za-z0-9._-]/g, '_') + '.mjs');
  try {
    copyFileSync(file, copy);
    const r = spawnSync(process.execPath, ['--check', copy], { encoding: 'utf8' });
    if (r.status !== 0) {
      const msg = (r.stderr || '').split('\n').slice(0, 4).join(' ').trim();
      return `语法错误：${msg}`;
    }
    return null;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

// 1. 首页必须在
const indexPath = join(PUBLIC_DIR, 'index.html');
if (!existsSync(indexPath)) {
  fail(`缺少 ${relative(ROOT, indexPath)}（没构建就发包 = 装上去必然白屏）`);
} else {
  const html = readFileSync(indexPath, 'utf8');
  const refs = new Set();
  for (const m of html.matchAll(/(?:src|href)\s*=\s*["']([^"']+)["']/gi)) {
    if (typeof m[1] === 'string' && m[1].startsWith('/assets/')) refs.add(m[1].slice(1));
  }
  if (refs.size === 0) fail('index.html 没有引用任何 /assets/ 资源');
  const files = listFiles(PUBLIC_DIR);
  const fileSet = new Set(files);
  for (const ref of refs) {
    if (!fileSet.has(ref)) fail(`index.html 引用了 ${ref}，但文件不存在（包和资源没一起发出去）`);
  }
  note(`index.html 引用 ${refs.size} 个资源`);

  // 2. 动态 import 的 chunk 也必须在（Vite 把它们拆成独立文件）
  const jsFiles = files.filter((f) => extname(f) === '.js');
  for (const jsFile of jsFiles) {
    const code = readFileSync(join(PUBLIC_DIR, jsFile), 'utf8');
    const dir = dirname(jsFile);
    for (const m of code.matchAll(/import\(\s*["']\.\/([^"']+)["']\s*\)/g)) {
      const target = (dir === '.' ? '' : dir + '/') + m[1];
      if (!fileSet.has(target)) {
        fail(`${jsFile} 动态 import 了 ./${m[1]}，但 ${target} 不存在`);
      }
    }
  }
  note(`JS 分片 ${jsFiles.length} 个`);

  // 3. 每个 JS 分片都得是能解析的合法 JS（否则浏览器直接 SyntaxError + 白屏）
  for (const jsFile of jsFiles) {
    const err = checkSyntax(join(PUBLIC_DIR, jsFile));
    if (err) fail(`${jsFile} ${err}`);
  }
}

// 4. package.json 的 files 必须带上 dist（否则 dist 整个不进包）
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const filesField = Array.isArray(pkg.files) ? pkg.files : [];
if (!filesField.some((f) => f === 'dist' || f.startsWith('dist/'))) {
  fail('package.json 的 files 里没有 dist —— 面板资源不会进发布包');
}
if (!filesField.includes('bin')) {
  fail('package.json 的 files 里没有 bin —— 命令入口不会进发布包');
}

if (!QUIET) {
  for (const n of notes) console.log('· ' + n);
  console.log('· public 目录: ' + relative(ROOT, PUBLIC_DIR));
}
if (problems.length) {
  console.error('发布前检查未通过：');
  for (const p of problems) console.error('  ✗ ' + p);
  process.exit(1);
}
console.log('发布前检查通过：面板资源齐全，JS 分片语法合法。');
