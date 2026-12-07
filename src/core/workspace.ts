// 工作目录（workspace）与路径白名单 —— 从 project 模块下沉的共享基础设施。
//
// 用户/agent 的一切落盘路径都必须落在 workspace 内（默认 ~/.nx-pg/workspace，
// NX_PG_WORKSPACE 可覆盖）。canvas 等模块复用同一守卫。
import { mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve, isAbsolute, sep, normalize } from 'node:path';
import { homedir } from 'node:os';
import { badInput } from './errors/index.js';
import { createStore } from './store.js';

const DEFAULT_WORKSPACE = resolve(homedir(), '.nx-pg', 'workspace');

let cachedWorkspace: string | null = null;

/** 工作目录：env > 持久化 > 默认 ~/.nx-pg/workspace */
export async function getWorkspace(): Promise<string> {
  if (cachedWorkspace) return cachedWorkspace;
  const env = process.env.NX_PG_WORKSPACE;
  if (env && env.trim()) {
    cachedWorkspace = resolve(env);
  } else {
    const store = await createStore<{ workspace?: string }>('project-settings.json');
    const saved = await store.get('workspace');
    cachedWorkspace = saved ? resolve(saved) : DEFAULT_WORKSPACE;
    if (!existsSync(cachedWorkspace)) {
      await mkdir(cachedWorkspace, { recursive: true });
    }
  }
  return cachedWorkspace;
}

/** 解析用户路径为绝对路径，并校验在工作目录内；支持 file:// URL。 */
export async function resolveWorkspacePath(inputPath: unknown): Promise<string> {
  if (typeof inputPath !== 'string' || !inputPath) {
    throw badInput('path 必填');
  }
  let p = inputPath;
  if (/^file:\/\//i.test(p)) {
    const { fileURLToPath } = await import('node:url');
    try {
      p = fileURLToPath(p);
    } catch {
      throw badInput(`无法解析 file:// URL: ${p}`);
    }
  }
  const workspace = await getWorkspace();
  const abs = isAbsolute(p) ? normalize(p) : normalize(resolve(workspace, p));
  const normWs = normalize(workspace) + sep;
  const normAbs = abs.endsWith(sep) ? abs : abs + sep;
  const cmp = (q: string): string => (process.platform === 'win32' ? q.toLowerCase() : q);
  if (!cmp(normAbs).startsWith(cmp(normWs)) && cmp(abs) !== cmp(normalize(workspace))) {
    throw badInput(`路径越界：必须在工作目录 ${workspace} 下`);
  }
  return abs;
}