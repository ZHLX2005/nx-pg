// 发布前闸门（scripts/check-dist.mjs）的行为。
//
// 这道闸门是为了把「包和面板资源没一起发出去」这类问题挡在发布之前：
// 用户报「装完打不开」时，第一步就该排除分发问题，而不是让人去猜。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SCRIPT = join(ROOT, 'scripts', 'check-dist.mjs');

function run(dir) {
  return spawnSync(process.execPath, [SCRIPT, '--dir', dir], { encoding: 'utf8', cwd: ROOT });
}

function makePublic(files) {
  const dir = mkdtempSync(join(tmpdir(), 'nx-pg-dist-'));
  for (const [rel, content] of Object.entries(files)) {
    const abs = join(dir, rel);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, content);
  }
  return dir;
}

test('资源齐全且 JS 合法 → 放行', () => {
  const dir = makePublic({
    'index.html': '<script type="module" src="/assets/index-abc.js"></script>',
    'assets/index-abc.js': 'export const a = 1;\n',
  });
  try {
    const r = run(dir);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /发布前检查通过/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('首页引用的文件缺失 → 拦下', () => {
  const dir = makePublic({
    'index.html': '<script type="module" src="/assets/index-abc.js"></script>',
    // assets/index-abc.js 故意不给
  });
  try {
    const r = run(dir);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /index-abc\.js/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('JS 分片语法坏掉 → 拦下（浏览器会直接 SyntaxError 白屏）', () => {
  const dir = makePublic({
    'index.html': '<script type="module" src="/assets/index-abc.js"></script>',
    'assets/index-abc.js': 'body { color: red }\n',
  });
  try {
    const r = run(dir);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /语法错误/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('动态 import 的 chunk 不在 → 拦下', () => {
  const dir = makePublic({
    'index.html': '<script type="module" src="/assets/index-abc.js"></script>',
    'assets/index-abc.js': 'import("./missing-chunk.js");\n',
  });
  try {
    const r = run(dir);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /missing-chunk\.js/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
