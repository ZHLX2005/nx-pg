// 文本节点动作（`！命令` 执行 / 本地路径打开）的解析。纯函数，Node 直接跑。
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EXEC_PREFIX,
  findTextNodeAction,
  normalizeCommandText,
  parseCommandLine,
  shortCommand,
} from '../../src/web/frontend/app/src/utils/textNodeAction.js';

test('EXEC_PREFIX 是全角叹号', () => {
  assert.equal(EXEC_PREFIX, '！');
});

test('parseCommandLine: 全角叹号开头，全角标点转半角', () => {
  assert.deepEqual(parseCommandLine('！start cmd /K “cd /d d：”'), {
    kind: 'exec',
    command: 'start cmd /K "cd /d d:"',
    label: '执行 start cmd /K "cd /d d:"',
  });
  // 半角 ! 不认，避免普通感叹句被当成命令
  assert.equal(parseCommandLine('!dir'), null);
  assert.equal(parseCommandLine('！'), null);
  assert.equal(parseCommandLine('！   '), null);
  assert.equal(parseCommandLine('普通文字'), null);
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