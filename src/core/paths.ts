// 路径与安全校验：项目里所有「东西放哪」都从这里取，不在别处拼字符串。
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { badInput } from './errors/index.js';
import type { SafeRelPath } from './brand.js';

// ---- 项目标识 ----
export const APP_NAME = 'nx-pg';
export const APP_TITLE = 'nx-pg';
export const APP_DESC = '本机工具：CLI 与 Web 面板同源';

// ---- 数据目录 ----
// 用户主目录下的 .nx-pg 放工作区；多文件 store 默认仍放在仓库根的 .nx-pg-store
// （与迁移前一致，避免丢用户数据）。两者都可用环境变量覆盖。
export const APP_DIR = join(homedir(), '.nx-pg');
export const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const DEFAULT_STORE_DIR = resolve(PROJECT_ROOT, '.nx-pg-store');
export const STORE_PATH = DEFAULT_STORE_DIR;

// ---- 端口 ----
export const DEFAULT_PORT = 7888;

// 测试必须能指向临时目录，否则会写脏用户的真实数据。
// NX_PG_STORE_DIR 是主开关（既有测试已在使用）；NX_PG_STORE 是 --store 的落点。
export const STORE_ENV = 'NX_PG_STORE';
export const STORE_DIR_ENV = 'NX_PG_STORE_DIR';

export function storeDirFromEnv(): string {
  return resolve(process.env[STORE_DIR_ENV] || process.env[STORE_ENV] || DEFAULT_STORE_DIR);
}

/** 兼容旧调用：返回 store 目录（展示用）。 */
export function storePathFromEnv(): string {
  return storeDirFromEnv();
}

// ---- 输入校验 ----
//
// 名称与路径分开校验：名称禁前导点（`.foo` 不像个名字），
// 路径允许（`.gitignore` 是完全正常的文件）。
export function assertSafeName(name: unknown, label = '名称'): string {
  if (!name || typeof name !== 'string') throw badInput(`${label}不能为空`);
  if (/[\\/]/.test(name) || name.includes('..') || name.startsWith('.')) {
    throw badInput(`非法 ${label}: ${name}`);
  }
  return name;
}

// 校验通过即品牌类型 SafeRelPath：下游拿到它就知道路径已经过安全检查。
export function assertSafeRelPath(
  input: unknown,
  { label = '文件路径', allowSubdir = true }: { label?: string; allowSubdir?: boolean } = {},
): SafeRelPath {
  if (!input || typeof input !== 'string') throw badInput(label + '不能为空');
  if (/^([a-zA-Z]:|[\\/])/.test(input)) throw badInput(label + '必须是相对路径: ' + input);
  const segments = input.split(/[\\/]+/).filter((x) => x !== '' && x !== '.');
  if (!segments.length) throw badInput('非法 ' + label + ': ' + input);
  if (segments.includes('..')) throw badInput(label + '不得包含 ..: ' + input);
  if (!allowSubdir && segments.length > 1) {
    throw badInput(label + '不能包含路径分隔符: ' + input);
  }
  return segments.join('/') as SafeRelPath;
}