// 静态资源服务（runtime/server.js）的两条硬约定：
//
//   1. 资源必须带 content-length 固定长度 —— 之前只 res.end(buf)，Node 走 chunked。
//      3.5MB 的主脚本走 chunked 时，部分中间设备（公司代理 / 安全软件 / 端口转发）
//      会把响应截断或改写，浏览器拿到的就不是那个文件了：主脚本解析失败 → 整页白屏，
//      控制台只剩一句 "Uncaught SyntaxError"，本机却完全正常。
//      固定长度 + 一次发完，是对这些中间设备最省事的做法。
//   2. 404 的正文必须写清缺的是哪个文件 —— 主脚本缺失时，这段正文是用户唯一能看到的线索。
//
// 另外锁住：越界路径仍然 403（不能因为改了响应头就放松路径校验）。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { request as httpRequest } from 'node:http';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { asAbsolutePath } from '../../src/core/brand.js';
import { PanelServer } from '../../src/runtime/server.js';
import { ApiRouter } from '../../src/runtime/api.js';

function makePublicDir() {
  const dir = mkdtempSync(join(tmpdir(), 'nx-pg-serve-'));
  mkdirSync(join(dir, 'assets'), { recursive: true });
  writeFileSync(join(dir, 'index.html'), '<html><body>nx-pg</body></html>');
  writeFileSync(join(dir, 'assets', 'index-abc.js'), 'console.log(1)\n');
  return asAbsolutePath(dir);
}

async function startServer(dir) {
  const server = new PanelServer(new ApiRouter([]), undefined, dir);
  const http = await server.start({ port: 0 });
  const port = http.address().port;
  return { server, http, port };
}

test('静态资源带 content-length，不再走 chunked', async () => {
  const dir = makePublicDir();
  const { http, port } = await startServer(dir);
  try {
    const res = await fetch(`http://127.0.0.1:${port}/assets/index-abc.js`);
    const body = await res.text();
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-length'), String(Buffer.byteLength(body)));
    assert.equal(res.headers.get('transfer-encoding'), null);
    assert.match(res.headers.get('content-type') ?? '', /javascript/);
    assert.equal(body, 'console.log(1)\n');
  } finally {
    http.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('缺失的资源返回 404，正文里写清缺的是哪个文件', async () => {
  const dir = makePublicDir();
  const { http, port } = await startServer(dir);
  try {
    const res = await fetch(`http://127.0.0.1:${port}/assets/index-missing.js`);
    const body = await res.text();
    assert.equal(res.status, 404);
    assert.match(body, /index-missing\.js/);
    assert.match(body, /nx-pg health/);
  } finally {
    http.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('越界路径仍然 403', async () => {
  const dir = makePublicDir();
  const { http, port } = await startServer(dir);
  try {
    // 用裸 http.request 而不是 fetch：fetch 会先把 /../ 折叠掉，测不到解码后的穿越。
    // 分隔符也要编码：WHATWG URL 会把整段 %2e%2e 当成点段消掉，
    // 只有把 '/' 一起编码（%2f）才能把 ../.. 原样送进服务端。
    const status = await new Promise((resolve_, reject) => {
      const req = httpRequest(
        { host: '127.0.0.1', port, path: '/%2e%2e%2f%2e%2e%2fpackage.json', method: 'GET' },
        (res) => {
          res.resume();
          res.on('end', () => resolve_(res.statusCode));
        },
      );
      req.on('error', reject);
      req.end();
    });
    assert.equal(status, 403);
  } finally {
    http.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
