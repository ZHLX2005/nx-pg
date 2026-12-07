// 覆盖 session 模块：单页租约的接管/失效语义 + 上次会话记录与恢复过滤。
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { rmSync, writeFileSync, mkdirSync } from 'node:fs';

process.env.NX_PG_STORE_DIR = resolve(process.cwd(), '.tmp-store-session');
rmSync(process.env.NX_PG_STORE_DIR, { recursive: true, force: true });

const { default: session } = await import('../../src/modules/session/index.js');
const find = (id) => session.actions.find((a) => a.id === id);
const ping = (client) => find('session.ping').run({ client }, { transport: 'http' });
const release = (client) => find('session.release').run({ client }, { transport: 'http' });

test('租约：第一个页面接管，第二个页面抢占后第一个失效', async () => {
  const a = await ping('tab-a');
  assert.equal(a.active, true);
  assert.equal(a.holder, 'tab-a');

  const b = await ping('tab-b');
  assert.equal(b.active, true, '新页面（新 clientId）应接管');
  assert.equal(b.holder, 'tab-b');

  const a2 = await ping('tab-a');
  assert.equal(a2.active, false, '老页面不能把租约抢回来，必须刷新');
  assert.equal(a2.holder, 'tab-b');
});

test('租约：持有者释放后，被踢的旧页面仍失效，新页面可接管', async () => {
  const rel = await release('tab-b');
  assert.equal(rel.released, true);
  assert.equal(rel.holder, null);

  // tab-a 之前被踢过：租约空出来也不自动复活
  const a = await ping('tab-a');
  assert.equal(a.active, false);

  // 刷新后的 tab-a（新 id）可以接管
  const fresh = await ping('tab-a-refreshed');
  assert.equal(fresh.active, true);
  assert.equal(fresh.holder, 'tab-a-refreshed');
});

test('租约：只有持有者能释放', async () => {
  const notHolder = await release('tab-b');
  assert.equal(notHolder.released, false);
  const state = await find('session.state').run({}, { transport: 'http' });
  assert.equal(state.holder, 'tab-a-refreshed');
});

test('上次会话：写入 → 读取（过滤掉不存在的文件）', async () => {
  const dir = resolve(process.cwd(), '.tmp-session-files');
  const alive = resolve(dir, 'alive.prg');
  const gone = resolve(dir, 'gone.prg');
  mkdirSync(dir, { recursive: true });
  writeFileSync(alive, 'x');
  try {
    await find('session.restore.set').run(
      { files: [alive, gone, alive], active: gone },
      { transport: 'http' },
    );
    const got = await find('session.restore.get').run({}, { transport: 'http' });
    assert.deepEqual(got.files, [alive], '不存在的文件要被过滤、重复要去重');
    assert.equal(got.active, alive, '激活项指向的文件不存在时回落到第一个可用文件');
    assert.equal(got.dropped, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('输入校验：session.ping 缺 client 时报参数错误', async () => {
  const { parseZodChannel } = await import('../../src/runtime/cli.js');
  const action = session.actions.find((a) => a.id === 'session.ping');
  assert.throws(() => parseZodChannel(action, []), /用法:.*client/);
});

test('cleanup', () => {
  rmSync(process.env.NX_PG_STORE_DIR, { recursive: true, force: true });
});
