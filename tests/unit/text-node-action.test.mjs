// 文本节点动作（`！命令` 执行 / 本地路径打开）的解析。纯函数，Node 直接跑。
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EXEC_PREFIXES,
  actionStripHeight,
  findTextNodeAction,
  normalizeCommandText,
  parseCommandLine,
  shortCommand,
} from '../../src/web/frontend/app/src/utils/textNodeAction.js';

test('EXEC_PREFIXES 同时支持半角与全角叹号', () => {
  assert.deepEqual(EXEC_PREFIXES, ['!', '！']);
});

test('parseCommandLine: 半角 / 全角叹号都认，全角标点转半角', () => {
  assert.deepEqual(parseCommandLine('！start cmd /K “cd /d d：”'), {
    kind: 'exec',
    command: 'start cmd /K "cd /d d:"',
    label: '执行 start cmd /K "cd /d d:"',
  });
  // 程序员常用半角
  assert.deepEqual(parseCommandLine('!start cmd /K "cd /d d:"'), {
    kind: 'exec',
    command: 'start cmd /K "cd /d d:"',
    label: '执行 start cmd /K "cd /d d:"',
  });
  assert.equal(parseCommandLine('!dir').command, 'dir');
  assert.equal(parseCommandLine('！'), null);
  assert.equal(parseCommandLine('!   '), null);
  assert.equal(parseCommandLine('普通文字'), null);
  // 不在行首的叹号不算（Hello! 不是命令）
  assert.equal(parseCommandLine('Hello!'), null);
});

test('normalizeCommandText: 只换全角标点，中文实参保持原样', () => {
  assert.equal(normalizeCommandText('echo 中文，测试'), 'echo 中文,测试');
  assert.equal(normalizeCommandText('“C:\\中文 目录\\a.txt”'), '"C:\\中文 目录\\a.txt"');
});

test('shortCommand: 压掉多余空白并截断', () => {
  assert.equal(shortCommand('  echo   hi  '), 'echo hi');
  const long = 'x'.repeat(60);
  assert.equal(shortCommand(long, 10), 'xxxxxxxxx…');
});

test('findTextNodeAction: 按行顺序取第一条，路径与命令共存', () => {
  assert.deepEqual(findTextNodeAction('D:\\a\\b.pdf'), {
    kind: 'open',
    target: 'D:\\a\\b.pdf',
    label: '打开 b.pdf',
  });

  const execFirst = findTextNodeAction('说明\n！echo hi\nD:\\a\\b.pdf');
  assert.equal(execFirst.kind, 'exec');
  assert.equal(execFirst.command, 'echo hi');

  const pathFirst = findTextNodeAction('D:\\a\\b.pdf\n！echo hi');
  assert.equal(pathFirst.kind, 'open');
  assert.equal(pathFirst.target, 'D:\\a\\b.pdf');

  assert.equal(findTextNodeAction('只有普通文字'), null);
});
test('findTextNodeAction: 网页链接也能识别（含引号）', () => {
  const action = findTextNodeAction('https://example.com/a?b=1');
  assert.equal(action.kind, 'open');
  assert.equal(action.target, 'https://example.com/a?b=1');
  assert.equal(findTextNodeAction('“https://example.com/x”').target, 'https://example.com/x');
  // 带空格的网址不认（避免把整段话当链接）
  assert.equal(findTextNodeAction('看这个 https://example.com/x 很好'), null);
});

test('actionStripHeight: 随字号与内边距缩放', () => {
  assert.equal(actionStripHeight(32, 14), 38); // linkFont 16 → 24 + 14
  assert.equal(actionStripHeight(20, 7), 22); // linkFont 10 → 15 + 7
});
