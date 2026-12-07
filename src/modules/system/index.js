// system 域：用操作系统默认程序打开本地路径（文件 / 目录 / URL）。
//
// 为什么必须放在服务端：浏览器沙箱不允许网页调起本地程序，而画布上的文本节点
// 经常写的就是本机绝对路径（"双击用默认应用打开这个文件"）。桌面版靠 Tauri 的
// shell.open，web 版只能让本机 Node 进程转交给系统。
//
// 安全边界：
//   - 服务只绑 127.0.0.1，且 api.js 对非 GET 请求校验 Origin（只有本机页面能调）
//   - 不经过 shell：Windows 用 rundll32 / explorer 直接传 argv，路径里的 & | ^ 不会被解释
//   - 路径必须真实存在（否则报 NOT_FOUND），避免「点了没反应」
import { spawn } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { resolve, normalize } from 'node:path';
import { homedir } from 'node:os';
import { badInput, notFound } from '../../core/errors/index.js';

/** 把用户粘进节点里的路径整理成可用的绝对路径：去引号、剥 file://、展开 ~ */
export function normalizeTarget(input) {
  let p = String(input ?? '').trim();
  if (!p) throw badInput('path 必填');
  // 文本节点里常带引号（"C:\a b\c.pdf"）
  if ((p.startsWith('"') && p.endsWith('"')) || (p.startsWith("'") && p.endsWith("'"))) {
    p = p.slice(1, -1).trim();
  }
  if (/^file:\/\//i.test(p)) {
    // file:///C:/x/y.pdf → C:/x/y.pdf；先去掉协议再做 URL 解码（中文/空格是 %XX）
    p = p.replace(/^file:\/\//i, '');
    if (/^\/[a-zA-Z]:/.test(p)) p = p.slice(1);
    try {
      p = decodeURIComponent(p);
    } catch {
      // 非法转义保持原样
    }
  }
  if (p === '~' || p.startsWith('~/') || p.startsWith('~\\')) {
    p = resolve(homedir(), p.slice(1).replace(/^[\\/]+/, ''));
  }
  return normalize(p);
}

function launch(command, args, { windowsVerbatimArguments = false } = {}) {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
      windowsVerbatimArguments,
    });

    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      child.removeListener('spawn', onSpawn);
      child.removeListener('error', onError);
      resolve(result);
    };
    const onSpawn = () => {
      try {
        child.unref();
      } catch {
        // ignore
      }
      finish({ pid: child.pid });
    };
    const onError = (error) => finish({ error });
    child.once('spawn', onSpawn);
    child.once('error', onError);
    // 极端情况下两个事件都不来：500ms 后按已启动处理，避免接口挂住
    setTimeout(() => {
      try {
        child.unref();
      } catch {
        // ignore
      }
      finish({ pid: child.pid });
    }, 500).unref?.();
  });
}

/** 平台分派：目录交给文件管理器，文件交给该类型的默认应用 */
export async function openWithSystem(absPath, isDirectory) {
  const [command, args] = openCommand(absPath, isDirectory)[0];
  const result = await launch(command, args);
  if (!result.error) return result;

  // 兜底：explorer / rundll32 起不来时，用 cmd start 再试一次
  if (process.platform === 'win32') {
    const fallback = await launch(
      process.env.ComSpec || 'cmd.exe',
      ['/d', '/s', '/c', `start "" "${absPath}"`],
      { windowsVerbatimArguments: true },
    );
    if (!fallback.error) return fallback;
  }
  throw new Error(`无法唤醒系统程序: ${result.error?.message ?? '未知错误'}`);
}

/** 把「要执行的命令」单独拆出来：`--dry` 与单测都靠它断言平台分派对不对 */
export function openCommand(absPath, isDirectory) {
  const platform = process.platform;
  if (platform === 'win32') {
    // 目录用 explorer（最稳，/n 强制新窗口，避免只切到已有窗口/标签页）；
    // 文件用 rundll32 的 FileProtocolHandler，等价于资源管理器里双击——
    // 交给注册表登记的默认程序，且不经过 shell。
    return isDirectory
      ? [['explorer.exe', [`/n,${absPath}`]]]
      : [['rundll32.exe', ['url.dll,FileProtocolHandler', absPath]]];
  }
  if (platform === 'darwin') return [['open', [absPath]]];
  return [['xdg-open', [absPath]]];
}

/**
 * 执行命令的 shell 包装。
 *
 * 必须经 shell：用户写的多是 `start cmd /K ...`、`dir` 这类 cmd 内建命令，
 * 直接 spawn 一个可执行文件是跑不起来的。Windows 用 `cmd /d /s /c`，
 * 其余平台用 `sh -c`。
 */
export function execCommand(command) {
  if (process.platform === 'win32') {
    // 外面再包一层引号：/s 会剥掉首尾这一层，内部引号（路径里的空格）原样交给 cmd。
    // 不这么包的话，Node 对 argv 的默认引号转义（\"）cmd 不认，带引号的路径会报
    // 「文件名、目录名或卷标语法不正确」。
    return [process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', `"${command}"`]];
  }
  return [process.env.SHELL || '/bin/sh', ['-c', command]];
}

function launchShell(command) {
  const [shell, args] = execCommand(command);
  // detached + unref：命令是「交出去就跑」，不阻塞 HTTP 响应，也不随服务退出被回收。
  // windowsHide 只藏外层 cmd 的黑框；`start cmd` 打开的窗口仍然是可见的。
  // windowsVerbatimArguments：不要让 Node 再给已经包好的命令做一次引号转义。
  const child = spawn(shell, args, {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
    windowsVerbatimArguments: process.platform === 'win32',
  });
  child.unref();
  child.on('error', () => {
    // 启动失败不影响响应；排障用 --dry 看将执行什么
  });
}

// ---------- 网页标题抓取（粘贴 URL 时自动补标题） ----------

const URL_TITLE_TIMEOUT_MS = 5000;
const URL_TITLE_MAX_BYTES = 512 * 1024;

const NAMED_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

function fromCodePointSafe(code) {
  try {
    return String.fromCodePoint(code);
  } catch {
    return '';
  }
}

/** 解 HTML 实体（只覆盖标题里常见的几类） */
export function decodeHtmlEntities(text) {
  return String(text ?? '')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => fromCodePointSafe(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => fromCodePointSafe(Number(dec)))
    .replace(/&([a-z]+);/gi, (m, name) => NAMED_ENTITIES[name.toLowerCase()] ?? m);
}

/** 从 HTML 里抽出 <title>，压掉多余空白，最长 200 字符 */
export function extractHtmlTitle(html) {
  const match = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(String(html ?? ''));
  if (!match) return '';
  return decodeHtmlEntities(match[1]).replace(/\s+/g, ' ').trim().slice(0, 200);
}

/** 先看响应头，再看 <meta charset>；都没有就按 UTF-8 */
export function detectHtmlCharset(contentType, headBytes) {
  const fromHeader = /charset\s*=\s*["']?([\w-]+)/i.exec(String(contentType ?? ''));
  if (fromHeader) return fromHeader[1];
  const head = Buffer.isBuffer(headBytes) ? headBytes.toString('latin1') : String(headBytes ?? '');
  const meta =
    /<meta[^>]+charset\s*=\s*["']?([\w-]+)/i.exec(head) ||
    /<meta[^>]+content\s*=\s*["'][^"']*charset\s*=\s*([\w-]+)/i.exec(head);
  return meta ? meta[1] : 'utf-8';
}

/**
 * 抓网页标题：只读前 512KB，5 秒超时。失败不抛错（标题留空即可），
 * 让「粘贴 URL」永远能落下一个节点，网络问题只影响标题补全。
 */
export async function fetchUrlTitle(url) {
  if (!/^https?:\/\//i.test(url)) throw badInput('只支持 http(s) 网址');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), URL_TITLE_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      redirect: 'follow',
      signal: controller.signal,
      headers: { 'user-agent': 'Mozilla/5.0 (compatible; nx-pg url-title)' },
    });

    const chunks = [];
    let size = 0;
    const reader = response.body?.getReader();
    if (reader) {
      while (size < URL_TITLE_MAX_BYTES) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        chunks.push(Buffer.from(value));
      }
      await reader.cancel().catch(() => {});
    }

    const buffer = Buffer.concat(chunks);
    const charset = detectHtmlCharset(response.headers.get('content-type'), buffer.subarray(0, 2048));
    let html;
    try {
      html = new TextDecoder(charset).decode(buffer);
    } catch {
      html = buffer.toString('utf8');
    }
    return { url, title: extractHtmlTitle(html), status: response.status };
  } catch (error) {
    return {
      url,
      title: '',
      error: error?.name === 'AbortError' ? '请求超时' : String(error?.message ?? error),
    };
  } finally {
    clearTimeout(timer);
  }
}

export default {
  id: 'system',
  title: '系统',
  order: 20,
  actions: [
    {
      id: 'system.open',
      cli: ['system', 'open'],
      http: ['POST', '/api/system/open'],
      summary: '用系统默认程序打开本地文件 / 目录（浏览器不允许，由本机服务代劳）',
      flags: {
        path: { type: 'string', required: true },
        // 只查不打开：排障（这个路径会被谁打开）与自动化测试用
        dry: { type: 'boolean', default: false },
      },
      run: async (ctx) => {
        const raw = String(ctx.path ?? '').trim();
        // 网址也给一条 CLI 路径（前端自己用 window.open，这里主要是给 agent / 终端用）
        if (/^https?:\/\//i.test(raw)) {
          const [command, args] = openCommand(raw, false)[0];
          if (ctx.dry) return { path: raw, kind: 'url', dry: true, command: [command, ...args].join(' ') };
          const started = await openWithSystem(raw, false);
          return { path: raw, kind: 'url', pid: started.pid };
        }

        const abs = normalizeTarget(raw);
        if (!existsSync(abs)) {
          throw notFound(`路径不存在: ${abs}`);
        }
        const isDirectory = statSync(abs).isDirectory();
        const kind = isDirectory ? 'directory' : 'file';
        const [command, args] = openCommand(abs, isDirectory)[0];
        if (ctx.dry) {
          return { path: abs, kind, dry: true, command: [command, ...args].join(' ') };
        }
        const started = await openWithSystem(abs, isDirectory);
        return { path: abs, kind, pid: started.pid };
      },
      render: (r) =>
        r.dry
          ? `将执行: ${r.command}`
          : `已用系统默认程序打开${r.kind === 'directory' ? '目录' : r.kind === 'url' ? '网址' : '文件'}: ${r.path}`,
    },
    {
      id: 'system.exec',
      cli: ['system', 'exec'],
      http: ['POST', '/api/system/exec'],
      summary: '执行本机 shell 命令（浏览器不能直接执行，由本机服务代劳）',
      flags: {
        command: { type: 'string', required: true },
        // 只查不执行：排障与自动化测试用（会真的跑命令，测试必须走 dry）
        dry: { type: 'boolean', default: false },
      },
      run: async (ctx) => {
        const command = String(ctx.command ?? '').trim();
        if (!command) throw badInput('command 必填');
        if (command.length > 4000) throw badInput('命令过长（上限 4000 字符）');

        const [shell, args] = execCommand(command);
        if (ctx.dry) {
          return { command, dry: true, shell, args, shellCommand: [shell, ...args].join(' ') };
        }
        launchShell(command);
        return { command, shell, started: true };
      },
      render: (r) => (r.dry ? `将执行: ${r.shellCommand}` : `已执行: ${r.command}`),
    },
    {
      id: 'system.urlTitle',
      cli: ['system', 'url-title'],
      http: ['GET', '/api/system/url-title'],
      summary: '抓取网页标题（粘贴 URL 时自动补全标题用）',
      flags: {
        url: { type: 'string', required: true },
      },
      run: async (ctx) => {
        const url = String(ctx.url ?? '').trim();
        if (!url) throw badInput('url 必填');
        return fetchUrlTitle(url);
      },
      render: (r) => (r.title ? r.title : `未能获取标题（${r.error || r.status || '页面没有 title'}）`),
    },
  ],
};
