// 覆盖 system 模块：路径整理 + 平台分派 + 「不存在就报错」。
// 不真的启动外部程序（--dry 只返回将要执行的命令），避免测试时弹一屏窗口。
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve, normalize } from 'node:path';
import { homedir } from 'node:os';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';

const {
  default: system,
  normalizeTarget,
  openCommand,
  extractHtmlTitle,
  detectHtmlCharset,
  fetchUrlTitle,
} = await import('../../src/modules/system/index.js');
const find = (id) => system.actions.find((a) => a.id === id);
const open = (path, extra = {}) => find('system.open').run({ path, dry: true, ...extra }, { transport: 'http' });

const DIR = resolve(process.cwd(), '.tmp-system-open');
const FILE = resolve(DIR, 'sample.txt');

test('normalizeTarget: 去引号 / 剥 file:// / 展开 ~', () => {
  assert.equal(normalizeTarget('"C:\\a b\\c.pdf"'), normalize('C:\\a b\\c.pdf'));
  assert.equal(normalizeTarget("'C:\\a b\\c.pdf'"), normalize('C:\\a b\\c.pdf'));
  // path.normalize 按运行平台处理分隔符：Windows 转反斜杠，POSIX 保持正斜杠。
  const fileUrlPath =
    process.platform === 'win32' ? normalize('D:\\x\\中文.pdf') : 'D:/x/中文.pdf';
  assert.equal(normalizeTarget('file:///D:/x/%E4%B8%AD%E6%96%87.pdf'), fileUrlPath);
  assert.equal(normalizeTarget('~/docs'), resolve(homedir(), 'docs'));
  assert.throws(() => normalizeTarget('   '), /path 必填/);
});

test('openCommand: 目录交文件管理器、文件交默认程序', () => {
  const [dirCmd] = openCommand('/tmp', true);
  const [fileCmd] = openCommand('/tmp/a.txt', false);
  if (process.platform === 'win32') {
    assert.equal(dirCmd[0], 'explorer.exe');
    // /n 强制新窗口；用 /n,<path> 的组合参数
    assert.ok(dirCmd[1][0].startsWith('/n,'));
    assert.equal(fileCmd[0], 'rundll32.exe');
    assert.equal(fileCmd[1][0], 'url.dll,FileProtocolHandler');
  } else if (process.platform === 'darwin') {
    assert.deepEqual(dirCmd, ['open', ['/tmp']]);
    assert.deepEqual(fileCmd, ['open', ['/tmp/a.txt']]);
  } else {
    assert.deepEqual(fileCmd, ['xdg-open', ['/tmp/a.txt']]);
  }
});

test('system.open: 文件 → kind=file，命令里带绝对路径', async () => {
  mkdirSync(DIR, { recursive: true });
  writeFileSync(FILE, 'hello');
  try {
    const res = await open(FILE);
    assert.equal(res.kind, 'file');
    assert.equal(res.dry, true);
    assert.ok(res.command.includes(resolve(FILE)), res.command);
  } finally {
    rmSync(DIR, { recursive: true, force: true });
  }
});

test('system.open: 目录 → kind=directory', async () => {
  mkdirSync(DIR, { recursive: true });
  try {
    const res = await open(DIR);
    assert.equal(res.kind, 'directory');
  } finally {
    rmSync(DIR, { recursive: true, force: true });
  }
});

test('system.open: 带引号的路径也能打开', async () => {
  mkdirSync(DIR, { recursive: true });
  writeFileSync(FILE, 'x');
  try {
    const res = await open(`"${FILE}"`);
    assert.equal(res.kind, 'file');
    assert.equal(res.path, resolve(FILE));
  } finally {
    rmSync(DIR, { recursive: true, force: true });
  }
});

test('system.open: 不存在的路径报「路径不存在」', async () => {
  await assert.rejects(open(resolve(process.cwd(), '.tmp-not-exists-xyz.pdf')), /路径不存在/);
});

test('system.open: 网址不查磁盘，直接交给系统默认浏览器', async () => {
  const res = await open('https://example.com/docs?a=1');
  assert.equal(res.kind, 'url');
  assert.ok(res.command.includes('https://example.com/docs?a=1'));
});

const exec = (command) => find('system.exec').run({ command, dry: true }, { transport: 'http' });

test('system.exec: dry 返回平台 shell 包装（Windows 走 cmd /d /s /c）', async () => {
  const res = await exec('echo hi');
  assert.equal(res.dry, true);
  assert.equal(res.command, 'echo hi');
  if (process.platform === 'win32') {
    assert.equal(res.shell.toLowerCase(), (process.env.ComSpec || 'cmd.exe').toLowerCase());
    assert.deepEqual(res.args, ['/d', '/s', '/c', '"echo hi"']);
  } else {
    assert.deepEqual(res.args, ['-c', 'echo hi']);
  }
});

test('system.exec: 空命令 / 超长命令报错', async () => {
  await assert.rejects(exec('   '), /command 必填/);
  await assert.rejects(exec('x'.repeat(4001)), /命令过长/);
});

test('extractHtmlTitle: 解实体 / 压空白 / 无 title', () => {
  assert.equal(extractHtmlTitle('<html><head><title> Hello &amp; World </title></head></html>'), 'Hello & World');
  assert.equal(extractHtmlTitle('<title>中文\n  标题</title>'), '中文 标题');
  assert.equal(extractHtmlTitle('<title>5 &lt; 6</title>'), '5 < 6');
  assert.equal(extractHtmlTitle('<html></html>'), '');
});

test('detectHtmlCharset: 响应头优先，其次 meta，最后 utf-8', () => {
  assert.equal(detectHtmlCharset('text/html; charset=GBK', Buffer.from('')), 'GBK');
  assert.equal(detectHtmlCharset('text/html', Buffer.from('<meta charset="gb2312">')), 'gb2312');
  assert.equal(
    detectHtmlCharset('text/html', Buffer.from('<meta http-equiv="Content-Type" content="text/html; charset=big5">')),
    'big5',
  );
  assert.equal(detectHtmlCharset('', Buffer.from('<html>')), 'utf-8');
});

test('fetchUrlTitle: 本机临时服务器抓标题；非 http(s) 拒绝', async () => {
  const server = http.createServer((req, res) => {
    res.setHeader('content-type', 'text/html; charset=utf-8');
    res.end('<html><head><title>本地标题 &amp; 测试</title></head></html>');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  try {
    const res = await fetchUrlTitle(`http://127.0.0.1:${port}/`);
    assert.equal(res.status, 200);
    assert.equal(res.title, '本地标题 & 测试');
  } finally {
    await new Promise((r) => server.close(r));
  }
  await assert.rejects(fetchUrlTitle('file:///D:/x.html'), /只支持 http\(s\)/);
});
