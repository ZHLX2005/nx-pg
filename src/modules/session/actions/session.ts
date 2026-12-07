// session 域 actions：单页面租约 + 上次会话恢复。
import { z } from 'zod';
import { basename } from 'node:path';
import { existsSync } from 'node:fs';
import { action } from '../../../runtime/action-decorator.js';
import { ActionBase, type ActionInput } from '../../../runtime/action-base.js';
import { createStore } from '../../../core/store.js';

const SEEN_TTL_MS = 30 * 60 * 1000;

const emptySession = z.object({});

interface Lease {
  holder: string | null;
  holderSince: number;
  clients: Record<string, number>;
}

interface LastSession {
  files: string[];
  active: string;
  at: string;
}

async function readLease(): Promise<Lease> {
  const store = await createStore<{ lease?: unknown }>('session.json');
  const raw = (await store.get('lease')) as { holder?: unknown; holderSince?: unknown; clients?: unknown } | undefined;
  const clients: Record<string, number> =
    raw && typeof raw.clients === 'object' && raw.clients ? { ...(raw.clients as Record<string, number>) } : {};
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

async function writeLease(lease: Lease): Promise<void> {
  const store = await createStore<{ lease?: Lease }>('session.json');
  await store.set('lease', lease);
}

async function ping(clientId: string) {
  const now = Date.now();
  const lease = await readLease();
  const wasHolder = lease.holder === clientId;
  const known = Object.prototype.hasOwnProperty.call(lease.clients, clientId);
  let active: boolean;
  if (wasHolder) active = true;
  else if (known) active = false;
  else {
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

async function release(clientId: string) {
  const lease = await readLease();
  if (lease.holder !== clientId) return { released: false, holder: lease.holder };
  lease.holder = null;
  lease.holderSince = 0;
  await writeLease(lease);
  return { released: true, holder: null };
}

async function readSession(): Promise<LastSession> {
  const store = await createStore<{ lastSession?: unknown }>('session.json');
  const raw = (await store.get('lastSession')) as
    | { files?: unknown; active?: unknown; at?: unknown }
    | undefined;
  if (!raw || typeof raw !== 'object') return { files: [], active: '', at: '' };
  const files = Array.isArray(raw.files) ? raw.files.filter((p): p is string => typeof p === 'string' && !!p) : [];
  return {
    files,
    active: typeof raw.active === 'string' ? raw.active : '',
    at: typeof raw.at === 'string' ? raw.at : '',
  };
}

async function writeSession({ files, active }: { files?: unknown; active?: unknown }): Promise<LastSession> {
  const list = (Array.isArray(files) ? files : [])
    .filter((p): p is string => typeof p === 'string' && !!p)
    .map((p) => p.trim())
    .filter(Boolean);
  const unique = Array.from(new Set(list));
  const session: LastSession = {
    files: unique,
    active: typeof active === 'string' && unique.includes(active) ? active : (unique[0] ?? ''),
    at: new Date().toISOString(),
  };
  const store = await createStore<{ lastSession?: LastSession }>('session.json');
  await store.set('lastSession', session);
  return session;
}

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

const clientInput = z.object({ client: z.string().min(1).describe('页面 clientId') });
const restoreSetInput = z.object({
  files: z.array(z.string()).default([]).describe('当前打开的文件列表'),
  active: z.string().default('').describe('激活文件'),
});

export class SessionPingAction extends ActionBase<typeof clientInput> {
  @action({
    id: 'session.ping',
    cli: ['session', 'ping'],
    http: ['POST', '/api/session/ping'],
    summary: '页面心跳：申请/确认独占编辑权（首次 ping 的页面接管）',
    input: clientInput,
    render: (r) =>
      r.active
        ? `active · 本页持有编辑权（${r.clients} 个页面在 ping）`
        : `inactive · 已被其他页面接管，刷新本页才能恢复编辑（${r.clients} 个页面在 ping）`,
  })
  override async run(ctx: ActionInput<this['_input']>) {
    return ping(ctx.client);
  }
}

export class SessionReleaseAction extends ActionBase<typeof clientInput> {
  @action({
    id: 'session.release',
    cli: ['session', 'release'],
    http: ['POST', '/api/session/release'],
    summary: '页面卸载时释放独占编辑权（只有持有者能释放）',
    input: clientInput,
    render: (r) => (r.released ? '已释放编辑权' : '未持有编辑权，忽略'),
  })
  override async run(ctx: ActionInput<this['_input']>) {
    return release(ctx.client);
  }
}

export class SessionStateAction extends ActionBase<typeof emptySession> {
  @action({
    id: 'session.state',
    cli: ['session', 'state'],
    http: ['GET', '/api/session/state'],
    summary: '查看当前编辑权持有者与在线页面数',
    input: emptySession,
    render: (r) =>
      r.holder
        ? `编辑权: ${r.holder.slice(0, 8)}…（${r.holderSince}）· 在线页面 ${r.clients} 个`
        : `编辑权空闲 · 在线页面 ${r.clients} 个`,
  })
  override async run(_ctx: ActionInput<this['_input']>) {
    const lease = await readLease();
    return {
      holder: lease.holder,
      holderSince: lease.holderSince ? new Date(lease.holderSince).toISOString() : '',
      clients: Object.keys(lease.clients).length,
    };
  }
}

export class SessionRestoreGetAction extends ActionBase<typeof emptySession> {
  @action({
    id: 'session.restore.get',
    cli: ['session', 'restore', 'get'],
    http: ['GET', '/api/session/restore'],
    summary: '读取上次会话（已过滤掉磁盘上不存在的文件）',
    input: emptySession,
    render: (r) =>
      r.files.length
        ? [
            `上次会话（${r.at || '未知时间'}）${r.dropped ? `，${r.dropped} 个文件已不存在` : ''}`,
            ...r.files.map((p: string) => `  ${p === r.active ? '*' : ' '} ${p}`),
          ].join('\n')
        : '(没有可恢复的上次会话)',
  })
  override async run(_ctx: ActionInput<this['_input']>) {
    return restorableSession();
  }
}

export class SessionRestoreSetAction extends ActionBase<typeof restoreSetInput> {
  @action({
    id: 'session.restore.set',
    cli: ['session', 'restore', 'set'],
    http: ['POST', '/api/session/restore'],
    summary: '记录当前打开的文件列表与激活项（面板在 tab 变化时上报）',
    input: restoreSetInput,
    render: (r) => `已记录 ${r.files.length} 个文件${r.active ? `，激活 ${basename(r.active)}` : ''}`,
  })
  override async run(ctx: ActionInput<this['_input']>) {
    return writeSession({ files: ctx.files, active: ctx.active });
  }
}