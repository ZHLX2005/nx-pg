// 面板静态资源的定位、清单与完整性自检（core/web-assets.js）。
//
// 这组用例锁的是**口径**，不是某一次实现的细节：
//   1. 首页引用的资源缺一个，就要报「分发不完整」——这正是「装完打不开」的一类真因；
//   2. 主脚本的字节数与 sha256 必须登记出来（前端看门狗靠它比对浏览器实际拿到的字节）；
//   3. 没构建过的目录要能被判定为「不是构建产物」，而不是安静地返回空清单。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { asAbsolutePath } from '../../src/core/brand.js';
import {
  assetManifest,
  referencedAssets,
  verifyWebAssets,
  pickPublicDir,
} from '../../src/core/web-assets.js';

function makePublicDir(files) {
  const dir = mkdtempSync(join(tmpdir(), 'nx-pg-assets-'));
  for (const [rel, content] of Object.entries(files)) {
    const abs = join(dir, rel);
    mkdirSync(join(abs, '..'), { recursive: true });
    writeFileSync(abs, content);
  }
  return asAbsolutePath(dir);
}

test('referencedAssets 只认 /assets/ 下的引用', () => {
  const html = `
    <script type="module" crossorigin src="/assets/index-abc.js"></script>
    <link rel="stylesheet" crossorigin href="/assets/index-abc.css">
    <link rel="icon" href="/favicon.ico">
  `;
  assert.deepEqual(referencedAssets(html), ['assets/index-abc.css', 'assets/index-abc.js']);
});

test('资源齐全时自检通过，并登记主脚本的字节数与 sha256', () => {
  const dir = makePublicDir({
    'index.html':
      '<script type="module" crossorigin src="/assets/index-abc.js"></script>' +
      '<link rel="stylesheet" crossorigin href="/assets/index-abc.css">',
    'assets/index-abc.js': 'console.log(1)\n',
    'assets/index-abc.css': 'body{margin:0}\n',
  });
  try {
    const report = verifyWebAssets(dir);
    assert.equal(report.ok, true);
    assert.deepEqual(report.problems, []);
    assert.equal(report.manifest.entry?.path, 'assets/index-abc.js');
    assert.equal(report.manifest.entry?.bytes, 'console.log(1)\n'.length);
    assert.match(report.manifest.entry?.sha256 ?? '', /^[0-9a-f]{64}$/);
    assert.deepEqual(report.manifest.missing, []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('首页引用的文件缺失时报「分发不完整」', () => {
  const dir = makePublicDir({
    'index.html': '<script type="module" crossorigin src="/assets/index-abc.js"></script>',
    // assets/index-abc.js 故意不给
  });
  try {
    const report = verifyWebAssets(dir);
    assert.equal(report.ok, false);
    assert.match(report.problems.join('\n'), /assets\/index-abc\.js/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('不是构建产物的目录（没有 index.html）要被判定为异常', () => {
  const dir = makePublicDir({ 'readme.txt': 'x' });
  try {
    const report = verifyWebAssets(dir);
    assert.equal(report.ok, false);
    assert.match(report.problems.join('\n'), /index\.html/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('pickPublicDir 取第一个存在的候选目录', () => {
  const missing = asAbsolutePath(join(tmpdir(), 'nx-pg-not-exist-' + Date.now()));
  const dir = makePublicDir({ 'index.html': '<html></html>' });
  try {
    assert.equal(pickPublicDir([missing, dir]), dir);
    assert.equal(pickPublicDir([missing]), missing);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('assetManifest 对没有主脚本的首页给出空 entry', () => {
  const dir = makePublicDir({ 'index.html': '<html><body>hi</body></html>' });
  try {
    const m = assetManifest(dir);
    assert.equal(m.entry, null);
    assert.ok(m.indexHtml);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
