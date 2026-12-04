// session 域：单页面租约（同一时刻只允许一个标签页在编辑）+ 上次会话恢复。
//
// 为什么需要租约：浏览器里随手开两个 tab 指向同一个 127.0.0.1:7888，两个页面的
// 自动保存会各写各的 .prg —— 后写的把先写的覆盖掉，用户的改动凭空消失。
// 桌面版不存在这个问题（一个进程一个窗口），web 版必须显式仲裁。
//
// 语义（刻意简单，够用就好）：
//   - 每个页面加载时生成一个**内存里的** clientId（刷新必然换新 id）
//   - 新 id 第一次 ping → 直接接管租约，原持有者在下一次 ping 时被判定失效
//   - 曾经 ping 过、且当前不是持有者的 id → 永远返回 active:false（必须刷新才能回来）
//   - 持有者关闭页面时 release → 租约空出来，但被踢掉的旧 id 不会自动复活
//
// 这套规则让「开第二个页面 / 刷新当前页面」都是「后来者接管、前者失效」，
// 而「两个 tab 各自定时 ping」不会互相抢——只有新 id 才能接管。
//
// 租约状态存 .nx-pg-store/session.json 而不是纯内存：CLI 是独立进程，
// 只放内存的话 `nx-pg session state` 永远看到空租约，与面板真实状态脱节。
import { createStore } from '../../core/store.js';
import { basename } from 'node:path';
import { existsSync } from 'node:fs';

// 超过这个时间没 ping 的 id 从租约里清掉（防无限增长）。
// 只清理「非持有者」，避免把正在用的页面挤掉。
const SEEN_TTL_MS = 30 * 60 * 1000;

async function readLease() {
  const store = await createStore('session.json');
  const raw = await store.get('lease');
  const clients = raw && typeof raw.clients === 'object' && raw.clients ? { ...raw.clients } : {};
  // 清掉过期的非持有者记录
  const now = Date.now();
  for (const [id, at] of Object.entries(clients)) {
    if (id !== raw?.holder && now - Number(at) > SEEN_TTL_MS) delete clients[id];
  }
  return {
    holder: typeof raw?.holder === 'string' && raw.holder && clients[raw.holder] ? raw.holder : null,
    holderSince: typeof raw?.holderSince === 'number' ? raw.holderSince : 0,
    clients,
  };
}

async function writeLease(lease) {
  const store = await createStore('session.json');
  await store.set('lease', lease);
}

async function ping(clientId) {
  const now = Date.now();
  const lease = await readLease();
  const wasHolder = lease.holder === clientId;
  const known = Object.prototype.hasOwnProperty.call(lease.clients, clientId);

  let active;
  if (wasHolder) {
    active = true;
  } else if (known) {
    // 老页面被接管过：不抢回来，等它自己刷新
    active = false;
  } else {
    // 全新页面（首次加载或刷新后）→ 接管
    lease.holder = clientId;
    lease.holderSince = now;
    active = true;
  }

  lease.clients[clientId] = now;
  await writeLease(lease);

  return {
    active,
    holder: lease.holder,
    holderSince: lease.holderSince ? new Date(lease.holderSince).toISOString() : '',
    reason: active ? 'holder' : 'superseded',
    clients: Object.keys(lease.clients).length,
  };
}

async function release(clientId) {
  const lease = await readLease();
  if (lease.holder !== clientId) {
    return { released: false, holder: lease.holder };
  }
  lease.holder = null;
  lease.holderSince = 0;
  await writeLease(lease);
  return { released: true, holder: null };
}

// ---- 上次会话（重启恢复） ----
//
// 存的是「用户离开时还开着的文件」，而不是「最近打开过的文件」：
// 前者要精确复原现场，后者只是历史。前端在 tabs 变化时把当前列表整体上报。

async function readSession() {
  const store = await createStore('session.json');
  const raw = await store.get('lastSession');
  if (!raw || typeof raw !== 'object') return { files: [], active: '', at: '' };
  const files = Array.isArray(raw.files) ? raw.files.filter((p) => typeof p === 'string' && p) : [];
  return {
    files,
    active: typeof raw.active === 'string' ? raw.active : '',
    at: typeof raw.at === 'string' ? raw.at : '',
  };
}

async function writeSession({ files, active }) {
  const list = (Array.isArray(files) ? files : [])
    .filter((p) => typeof p === 'string' && p)
    .map((p) => p.trim())
    .filter(Boolean);
  const unique = Array.from(new Set(list));
  const session = {
    files: unique,
    active: typeof active === 'string' && unique.includes(active) ? active : (unique[0] ?? ''),
    at: new Date().toISOString(),
  };
  const store = await createStore('session.json');
  await store.set('lastSession', session);
  return session;
}

// 恢复前先筛掉已经不存在的文件（用户可能已经删了/移走了），
// 免得启动时对着一堆死链逐个弹错误。
async function restorableSession() {
  const session = await readSession();
  const files = session.files.filter((p) => existsSync(p));
  return {
    ...session,
    files,
    active: files.includes(session.active) ? session.active : (files[0] ?? ''),
    dropped: session.files.length - files.length,
  };
}

export default {
  id: 'session',
  title: '页面会话',
  order: 5,
  actions: [
    {
      id: 'session.ping',
      cli: ['session', 'ping'],
      http: ['POST', '/api/session/ping'],
      summary: '页面心跳：申请/确认独占编辑权（首次 ping 的页面接管）',
      flags: { client: { type: 'string', required: true } },
      run: async (ctx) => ping(ctx.client),
      render: (r) =>
        r.active
          ? `active · 本页持有编辑权（${r.clients} 个页面在 ping）`
          : `inactive · 已被其他页面接管，刷新本页才能恢复编辑（${r.clients} 个页面在 ping）`,
    },

    {
      id: 'session.release',
      cli: ['session', 'release'],
      http: ['POST', '/api/session/release'],
      summary: '页面卸载时释放独占编辑权（只有持有者能释放）',
      flags: { client: { type: 'string', required: true } },
      run: async (ctx) => release(ctx.client),
      render: (r) => (r.released ? '已释放编辑权' : '未持有编辑权，忽略'),
    },

    {
      id: 'session.state',
      cli: ['session', 'state'],
      http: ['GET', '/api/session/state'],
      summary: '查看当前编辑权持有者与在线页面数',
      run: async () => {
        const lease = await readLease();
        return {
          holder: lease.holder,
          holderSince: lease.holderSince ? new Date(lease.holderSince).toISOString() : '',
          clients: Object.keys(lease.clients).length,
        };
      },
      render: (r) =>
        r.holder
          ? `编辑权: ${r.holder.slice(0, 8)}…（${r.holderSince}）· 在线页面 ${r.clients} 个`
          : `编辑权空闲 · 在线页面 ${r.clients} 个`,
    },

    {
      id: 'session.restore.get',
      cli: ['session', 'restore', 'get'],
      http: ['GET', '/api/session/restore'],
      summary: '读取上次会话（已过滤掉磁盘上不存在的文件）',
      run: () => restorableSession(),
      render: (r) =>
        r.files.length
          ? [
              `上次会话（${r.at || '未知时间'}）${r.dropped ? `，${r.dropped} 个文件已不存在` : ''}`,
              ...r.files.map((p) => `  ${p === r.active ? '*' : ' '} ${p}`),
            ].join('\n')
          : '(没有可恢复的上次会话)',
    },

    {
      id: 'session.restore.set',
      cli: ['session', 'restore', 'set'],
      http: ['POST', '/api/session/restore'],
      summary: '记录当前打开的文件列表与激活项（面板在 tab 变化时上报）',
      flags: {
        files: { type: 'array', default: [] },
        active: { type: 'string', default: '' },
      },
      run: async (ctx) => writeSession({ files: ctx.files, active: ctx.active }),
      render: (r) => `已记录 ${r.files.length} 个文件${r.active ? `，激活 ${basename(r.active)}` : ''}`,
    },
  ],
};
