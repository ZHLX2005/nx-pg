// 文本节点「本地路径 → 显式链接」的判定。纯函数，Node 直接跑。
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isLocalPath,
  findOpenTarget,
  shortPathName,
  stripWrappingQuotes,
} from '../../src/web/frontend/app/src/utils/localPathTarget.js';

test('stripWrappingQuotes: 半角 / 全角引号都去掉', () => {
  assert.equal(stripWrappingQuotes('"D:\\a b\\c.pdf"'), 'D:\\a b\\c.pdf');
  assert.equal(stripWrappingQuotes("'D:\\a b\\c.pdf'"), 'D:\\a b\\c.pdf');
  assert.equal(stripWrappingQuotes('“D:\\a b\\c.pdf”'), 'D:\\a b\\c.pdf');
  assert.equal(stripWrappingQuotes(' 无引号 '), '无引号');
});

test('isLocalPath: 只认绝对路径，网址 / 盘符前缀 / 相对路径都不算', () => {
  assert.equal(isLocalPath('D:\\a\\b.pdf'), true);
  assert.equal(isLocalPath('D:/a/b.pdf'), true);
  assert.equal(isLocalPath('"C:\\x y\\z.txt"'), true);
  assert.equal(isLocalPath('\\\\server\\share\\a.txt'), true);
  assert.equal(isLocalPath('/tmp/a.txt'), true);
  assert.equal(isLocalPath('~/docs'), true);
  assert.equal(isLocalPath('file:///D:/x/a.pdf'), true);

  assert.equal(isLocalPath('https://example.com/a.pdf'), false);
  assert.equal(isLocalPath('mailto:a@b.com'), false);
  assert.equal(isLocalPath('C:'), false);
  assert.equal(isLocalPath('a/b.txt'), false);
  assert.equal(isLocalPath('./a.txt'), false);
  assert.equal(isLocalPath('//example.com/a'), false);
  assert.equal(isLocalPath(''), false);
});

test('shortPathName: 取最后一段，过长截断', () => {
  assert.equal(shortPathName('D:\\x\\中文.pdf'), '中文.pdf');
  assert.equal(shortPathName('file:///D:/x/%E4%B8%AD%E6%96%87.pdf'), '中文.pdf');
  assert.equal(shortPathName('D:\\'), 'D:\\');
  assert.equal(shortPathName('~/docs/'), 'docs');
  const long = 'D:\\a\\' + 'x'.repeat(40) + '.txt';
  assert.ok(shortPathName(long).endsWith('…'));
});

test('findOpenTarget: 整行是路径才认，多行取第一条', () => {
  assert.deepEqual(findOpenTarget('D:\\a\\b.pdf'), { target: 'D:\\a\\b.pdf', label: '打开 b.pdf' });
  assert.deepEqual(findOpenTarget('第一行说明\nD:\\a\\b.pdf\n第二行'), {
    target: 'D:\\a\\b.pdf',
    label: '打开 b.pdf',
  });
  // 路径混在句子里不做隐形提取
  assert.equal(findOpenTarget('打开这个文件 D:\\a\\b.pdf'), null);
  assert.equal(findOpenTarget('https://example.com'), null);
  assert.equal(findOpenTarget('普通文字'), null);
});