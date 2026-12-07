// project 域 actions：.prg 文件读写、目录管理、最近文件列表。
import { z } from 'zod';
import { readFile, writeFile, mkdir, readdir, rename, stat, unlink, rmdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { sep, dirname, basename } from 'node:path';
import { action } from '../../../runtime/action-decorator.js';
import { ActionBase, type ActionInput } from '../../../runtime/action-base.js';
import { createStore } from '../../../core/store.js';
import { getWorkspace, resolveWorkspacePath } from '../../../core/workspace.js';

interface RecentFile {
  path: string;
  name: string;
  lastOpenedAt: string;
}

const empty = z.object({});
const pathOnly = z.object({ path: z.string().min(1).describe('路径（相对工作目录或绝对路径）') });
const pathOptional = z.object({ path: z.string().optional().describe('目录路径（空 = 工作目录）') });

export class WorkspaceAction extends ActionBase<typeof empty> {
  @action({
    id: 'project.workspace',
    cli: ['project', 'workspace'],
    http: ['GET', '/api/project/workspace'],
    summary: '返回工作目录（workspace root）',
    input: empty,
    render: (r) => `${r.path}${r.isDefault ? '    （默认 ~/.nx-pg/workspace）' : ''}`,
  })
  override async run(_ctx: ActionInput<this['_input']>) {
    const workspace = await getWorkspace();
    return { path: workspace, isDefault: !process.env.NX_PG_WORKSPACE };
  }
}

export class FsReadAction extends ActionBase<typeof pathOnly> {
  @action({
    id: 'project.fs.read',
    cli: ['project', 'fs', 'read'],
    http: ['GET', '/api/project/fs/read'],
    summary: '读取 .prg / 任意文件字节（query: path）',
    input: pathOnly,
    render: (r) => `${r.path}    ${r.size} bytes`,
  })
  override async run(ctx: ActionInput<this['_input']>) {
    const abs = await resolveWorkspacePath(ctx.path);
    const buf = await readFile(abs);
    return { path: abs, size: buf.length, dataB64: buf.toString('base64') };
  }
}

const writeInput = z.object({
  path: z.string().min(1).describe('目标路径'),
  b64: z.string().min(1).describe('base64 字节'),
});

export class FsWriteAction extends ActionBase<typeof writeInput> {
  @action({
    id: 'project.fs.write',
    cli: ['project', 'fs', 'write'],
    http: ['POST', '/api/project/fs/write'],
    summary: '写入字节（body: { path, b64 }）',
    input: writeInput,
    render: (r) => `wrote ${r.size} bytes -> ${r.path}`,
  })
  override async run(ctx: ActionInput<this['_input']>) {
    const abs = await resolveWorkspacePath(ctx.path);
    await mkdir(dirname(abs), { recursive: true });
    const buf = Buffer.from(ctx.b64, 'base64');
    await writeFile(abs, buf);
    return { path: abs, size: buf.length };
  }
}

export class FsExistsAction extends ActionBase<typeof pathOnly> {
  @action({
    id: 'project.fs.exists',
    cli: ['project', 'fs', 'exists'],
    http: ['GET', '/api/project/fs/exists'],
    summary: '判断路径是否存在',
    input: pathOnly,
  })
  override async run(ctx: ActionInput<this['_input']>) {
    const abs = await resolveWorkspacePath(ctx.path);
    return { path: abs, exists: existsSync(abs) };
  }
}

export class FsMkdirAction extends ActionBase<typeof pathOnly> {
  @action({
    id: 'project.fs.mkdir',
    cli: ['project', 'fs', 'mkdir'],
    http: ['POST', '/api/project/fs/mkdir'],
    summary: '建目录（递归）',
    input: pathOnly,
  })
  override async run(ctx: ActionInput<this['_input']>) {
    const abs = await resolveWorkspacePath(ctx.path);
    await mkdir(abs, { recursive: true });
    return { path: abs };
  }
}

interface DirEntry {
  name: string;
  isDirectory: boolean;
  isFile: boolean;
  isSymlink: boolean;
  mtimeMs: number;
}

export class FsReaddirAction extends ActionBase<typeof pathOptional> {
  @action({
    id: 'project.fs.readdir',
    cli: ['project', 'fs', 'readdir'],
    http: ['GET', '/api/project/fs/readdir'],
    summary: '列目录条目（path 可选；空 = 工作目录）',
    input: pathOptional,
    render: (r) => r.entries.map((e: DirEntry) => `  ${e.isDirectory ? '📁' : '📄'} ${e.name}`).join('\n') || '(空)',
  })
  override async run(ctx: ActionInput<this['_input']>) {
    const target = ctx.path ? await resolveWorkspacePath(ctx.path) : await getWorkspace();
    const entries = await readdir(target, { withFileTypes: true });
    const entriesWithStat: DirEntry[] = await Promise.all(
      entries.map(async (e) => {
        let mtimeMs = 0;
        try {
          mtimeMs = (await stat(target + sep + e.name)).mtimeMs;
        } catch {
          // 悬空符号链接等不阻断列表
        }
        return {
          name: e.name,
          isDirectory: e.isDirectory(),
          isFile: e.isFile(),
          isSymlink: e.isSymbolicLink(),
          mtimeMs,
        };
      }),
    );
    return {
      path: target,
      entries: entriesWithStat.sort((a, b) =>
        a.isDirectory === b.isDirectory ? a.name.localeCompare(b.name) : a.isDirectory ? -1 : 1,
      ),
    };
  }
}

const renameInput = z.object({
  from: z.string().min(1).describe('源路径'),
  to: z.string().min(1).describe('目标路径'),
});

export class FsRenameAction extends ActionBase<typeof renameInput> {
  @action({
    id: 'project.fs.rename',
    cli: ['project', 'fs', 'rename'],
    http: ['POST', '/api/project/fs/rename'],
    summary: '重命名 / 移动',
    input: renameInput,
  })
  override async run(ctx: ActionInput<this['_input']>) {
    const a = await resolveWorkspacePath(ctx.from);
    const b = await resolveWorkspacePath(ctx.to);
    await rename(a, b);
    return { from: a, to: b };
  }
}

export class FsRemoveAction extends ActionBase<typeof pathOnly> {
  @action({
    id: 'project.fs.remove',
    cli: ['project', 'fs', 'remove'],
    http: ['POST', '/api/project/fs/remove'],
    summary: '删除文件或目录（递归）',
    input: pathOnly,
  })
  override async run(ctx: ActionInput<this['_input']>) {
    const abs = await resolveWorkspacePath(ctx.path);
    const s = await stat(abs);
    if (s.isDirectory()) await rmRecursive(abs);
    else await unlink(abs);
    return { path: abs };
  }
}

export class RecentListAction extends ActionBase<typeof empty> {
  @action({
    id: 'project.recent.list',
    cli: ['recent', 'list'],
    http: ['GET', '/api/recent/list'],
    summary: '列出最近打开的 .prg 文件',
    input: empty,
    render: (r) => r.files.map((f: RecentFile, i: number) => `  ${i + 1}. ${f.path}`).join('\n') || '(无最近文件)',
  })
  override async run(_ctx: ActionInput<this['_input']>) {
    const store = await createStore<{ files?: RecentFile[] }>('recent-files.json');
    const raw = (await store.get('files')) || [];
    return { files: Array.isArray(raw) ? raw : [] };
  }
}

export class RecentAddAction extends ActionBase<typeof pathOnly> {
  @action({
    id: 'project.recent.add',
    cli: ['recent', 'add'],
    http: ['POST', '/api/recent/add'],
    summary: '添加最近打开的文件（path 必填）',
    input: pathOnly,
  })
  override async run(ctx: ActionInput<this['_input']>) {
    const abs = await resolveWorkspacePath(ctx.path);
    const store = await createStore<{ files?: RecentFile[] }>('recent-files.json');
    const files = ((await store.get('files')) || []).filter((f) => f.path !== abs);
    files.unshift({ path: abs, name: basename(abs), lastOpenedAt: new Date().toISOString() });
    await store.set('files', files.slice(0, 20));
    return { files: files.slice(0, 20) };
  }
}

export class RecentRemoveAction extends ActionBase<typeof pathOnly> {
  @action({
    id: 'project.recent.remove',
    cli: ['recent', 'remove'],
    http: ['POST', '/api/recent/remove'],
    summary: '从最近文件列表删除一条',
    input: pathOnly,
  })
  override async run(ctx: ActionInput<this['_input']>) {
    const abs = await resolveWorkspacePath(ctx.path);
    const store = await createStore<{ files?: RecentFile[] }>('recent-files.json');
    const files = ((await store.get('files')) || []).filter((f) => f.path !== abs);
    await store.set('files', files);
    return { files };
  }
}

async function rmRecursive(abs: string): Promise<void> {
  const entries = await readdir(abs, { withFileTypes: true });
  for (const e of entries) {
    const p = abs + sep + e.name;
    if (e.isDirectory()) await rmRecursive(p);
    else await unlink(p);
  }
  await rmdir(abs);
}