// 面板静态资源（dist/web/public）的定位、清单与完整性自检。
//
// 为什么单独成文件：「这个安装到底完不完整」是跨层的问题——
//   · runtime/server.ts 只管把文件发出去；
//   · home.health / home.assets 要给用户一条可执行的结论；
//   · scripts/check-dist.mjs 要在发布前拦住「包和资源没一起发出去」；
//   · 前端 index.html 的启动看门狗要在白屏时说出「哪个文件不对」。
// 这四处一旦各写各的，口径就会漂，所以统一放 core，别的层只调用。
//
// 背景（为什么现在需要它）：发布包被装到别人机器上时，浏览器偶发
// 「Uncaught SyntaxError: Unexpected token '{'」，来源是主脚本 index-*.js。
// 逐项核验过：发布 tarball 里主脚本语法合法、所有动态 import 的 chunk 都在包里、
// 本机全新安装也能正常打开——说明别人机器上浏览器拿到的**响应体**和文件本身不一致
// （被中间代理/安全软件截断或替换）。所以光有「文件在不在」不够，
// 还要能回答「我拿到的这份字节是不是服务端那份」，并把结论摆到用户眼前。
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { PROJECT_ROOT } from './paths.js';
import { asAbsolutePath, type AbsolutePath } from './brand.js';

/** 只对这些扩展名算 sha256：字体与 sourcemap 体积大且不影响能否打开。 */
const HASHED_EXT = new Set(['.js', '.css', '.mjs', '.html']);

/** 面板首页（index.html）里引用的资源前缀。 */
export const ASSET_PREFIX = '/assets/';

export interface AssetEntry {
  /** 相对 public 根的路径，如 "assets/index-abc.js"。 */
  path: string;
  bytes: number;
  sha256: string | null;
}

export interface AssetManifest {
  /** public 根目录（绝对路径）。 */
  dir: string;
  /** 首页文件；缺失说明这个安装根本不是构建产物。 */
  indexHtml: AssetEntry | null;
  /** public 目录下的全部文件。 */
  files: AssetEntry[];
  /** 首页引用了但磁盘上不存在的路径。 */
  missing: string[];
  /** 首页引用的主脚本（第一个 .js 引用）；面板能不能打开就看它。 */
  entry: AssetEntry | null;
}

export interface WebAssetReport {
  ok: boolean;
  dir: string;
  /** 人类可读的问题清单；空数组表示完整。 */
  problems: string[];
  manifest: AssetManifest;
}

/**
 * 选 public 根目录：按顺序取第一个存在的。
 *
 * 顺序有讲究：
 *   1. <包根>/dist/web/public —— 发布包与仓库构建产物（产物态，真实在跑的那份）
 *   2. <包根>/src/web/public  —— 源码态兜底（dev 未构建时）
 */
export function pickPublicDir(candidates: readonly AbsolutePath[]): AbsolutePath {
  for (const c of candidates) {
    if (existsSync(c)) return c;
  }
  return candidates[0] ?? asAbsolutePath(resolve(PROJECT_ROOT, 'dist', 'web', 'public'));
}

/** 仓库/发布包的默认候选目录。 */
export function defaultPublicDirCandidates(): AbsolutePath[] {
  return [
    asAbsolutePath(resolve(PROJECT_ROOT, 'dist', 'web', 'public')),
    asAbsolutePath(resolve(PROJECT_ROOT, 'src', 'web', 'public')),
  ];
}

function sha256(buf: Buffer): string {
  return createHash('sha256').update(buf).digest('hex');
}

function toEntry(root: string, file: string): AssetEntry | null {
  const abs = join(root, file);
  let bytes: number;
  try {
    bytes = statSync(abs).size;
  } catch {
    return null;
  }
  const ext = file.slice(file.lastIndexOf('.'));
  const hashed = HASHED_EXT.has(ext);
  let hash: string | null = null;
  if (hashed) {
    try {
      hash = sha256(readFileSync(abs));
    } catch {
      hash = null;
    }
  }
  return { path: file.split(sep).join('/'), bytes, sha256: hash };
}

/** 递归列出 public 下的文件（相对路径，统一用 '/' 分隔——要和 URL 里的路径能直接比）。 */
function listFiles(root: string): string[] {
  const out: string[] = [];
  const walk = (dir: string): void => {
    let entries: string[];
    try {
      entries = readdirSync(dir);
    } catch {
      return;
    }
    for (const name of entries) {
      const abs = join(dir, name);
      let st;
      try {
        st = statSync(abs);
      } catch {
        continue;
      }
      if (st.isDirectory()) walk(abs);
      else out.push(relative(root, abs).split(sep).join('/'));
    }
  };
  walk(root);
  return out.sort();
}

/** 从 index.html 里抠出它引用的资源路径（/assets/xxx.js、/assets/xxx.css）。 */
export function referencedAssets(html: string): string[] {
  const out = new Set<string>();
  const re = /(?:src|href)\s*=\s*["']([^"']+)["']/gi;
  for (const m of html.matchAll(re)) {
    const url = m[1];
    if (typeof url !== 'string') continue;
    if (!url.startsWith(ASSET_PREFIX)) continue;
    out.add(url.slice(1)); // 去掉前导 '/'
  }
  return [...out].sort();
}

/** 读一份完整的资源清单（含首页引用与缺失项）。 */
export function assetManifest(dir: AbsolutePath): AssetManifest {
  const indexHtmlPath = join(dir, 'index.html');
  const indexEntry = existsSync(indexHtmlPath) ? toEntry(dir, 'index.html') : null;
  const html = indexEntry ? readFileSync(indexHtmlPath, 'utf8') : '';
  const referenced = referencedAssets(html);
  const files = listFiles(dir);
  const fileSet = new Set(files);
  const missing = referenced.filter((r) => !fileSet.has(r));
  const entryRef = referenced.find((r) => r.endsWith('.js')) ?? null;
  const entry = entryRef ? (files.includes(entryRef) ? toEntry(dir, entryRef) : null) : null;
  return {
    dir,
    indexHtml: indexEntry,
    files: files.map((f) => toEntry(dir, f)).filter((e): e is AssetEntry => e !== null),
    missing,
    entry,
  };
}

/**
 * 完整性自检：这个安装的面板资源齐不齐。
 *
 * 判据（都是「打不开面板」的真实原因，不是猜测）：
 *   1. index.html 不在 → 装的不是构建产物（多半是装了个源码包/半成品包）；
 *   2. 首页引用的资源缺失 → 分发时漏文件（用户猜的「包和 nx-pg 没一起分发」就是这种）；
 *   3. 主脚本不在 → 面板必然白屏。
 */
export function verifyWebAssets(dir?: AbsolutePath): WebAssetReport {
  const root = dir ?? pickPublicDir(defaultPublicDirCandidates());
  const manifest = assetManifest(root);
  const problems: string[] = [];
  if (!manifest.indexHtml) {
    problems.push(`缺少 index.html（${root} 不是构建产物目录）`);
  }
  for (const m of manifest.missing) {
    problems.push(`首页引用了 ${m}，但文件不存在`);
  }
  if (manifest.indexHtml && !manifest.entry) {
    problems.push('首页没有引用任何 .js 主脚本（面板无法启动）');
  }
  return { ok: problems.length === 0, dir: root, problems, manifest };
}
