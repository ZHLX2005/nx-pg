// system 域 service：打开本地路径 / 执行命令 / 抓网页标题。
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve, normalize } from 'node:path';
import { homedir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { badInput } from '../../core/errors/index.js';

/** 把用户粘进节点里的路径整理成可用的绝对路径：去引号、剥 file://、展开 ~ */
export function normalizeTarget(input: unknown): string {
  let p = String(input ?? '').trim();
  if (!p) throw badInput('path 必填');
  if ((p.startsWith('"') && p.endsWith('"')) || (p.startsWith("'") && p.endsWith("'"))) {
    p = p.slice(1, -1).trim();
  }
  if (/^file:\/\//i.test(p)) {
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

export type CommandSpec = [string, string[]];

/** 平台分派：目录交给文件管理器，文件交给该类型的默认应用 */
export function openCommand(absPath: string, isDirectory: boolean): CommandSpec[] {
  const platform = process.platform;
  if (platform === 'win32') {
    return isDirectory
      ? [['explorer.exe', [`/n,${absPath}`]]]
      : [['rundll32.exe', ['url.dll,FileProtocolHandler', absPath]]];
  }
  if (platform === 'darwin') return [['open', [absPath]]];
  // Linux / WSL / 其他 POSIX：按常见度依次尝试（xdg-open 不一定装了；
  // WSL 用 wslview，GNOME/KDE 各有自己的 opener）。
  return [
    ['xdg-open', [absPath]],
    ['gio', ['open', absPath]],
    ['gnome-open', [absPath]],
    ['kde-open5', [absPath]],
    ['kde-open', [absPath]],
    ['wslview', [absPath]],
  ];
}

interface LaunchResult {
  pid?: number;
  error?: Error;
}

function launch(
  command: string,
  args: string[],
  { windowsVerbatimArguments = false, windowsHide = false } = {},
): Promise<LaunchResult> {
  return new Promise((resolve_) => {
    const child = spawn(command, args, {
      detached: true,
      stdio: 'ignore',
      windowsHide,
      windowsVerbatimArguments,
    });

    let settled = false;
    const finish = (result: LaunchResult) => {
      if (settled) return;
      settled = true;
      child.removeListener('spawn', onSpawn);
      child.removeListener('error', onError);
      resolve_(result);
    };
    const onSpawn = () => {
      try {
        child.unref();
      } catch {
        // ignore
      }
      finish({ pid: child.pid });
    };
    const onError = (error: Error) => finish({ error });
    child.once('spawn', onSpawn);
    child.once('error', onError);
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

export async function openWithSystem(absPath: string, isDirectory: boolean): Promise<LaunchResult> {
  const attempts = openCommand(absPath, isDirectory);
  let lastError: Error | undefined;
  for (const [command, args] of attempts) {
    const result = await launch(command, args);
    if (!result.error) {
      // 从后台进程启动 Explorer 时，新窗口常在浏览器后面（不抢前台）。
      // 目录打开后主动把它 ShowWindow + SetForegroundWindow，用户才看得到。
      if (isDirectory) activateExplorerWindow(absPath);
      return result;
    }
    lastError = result.error;
  }

  if (process.platform === 'win32') {
    const fallback = await launch(
      resolveShell(),
      ['/d', '/s', '/c', `start "" "${absPath}"`],
      { windowsVerbatimArguments: true, windowsHide: true },
    );
    if (!fallback.error) {
      if (isDirectory) activateExplorerWindow(absPath);
      return fallback;
    }
    lastError = fallback.error;
  }
  const tried = attempts.map(([cmd]) => cmd).join(', ');
  throw new Error(
    `无法打开（平台 ${process.platform}，尝试: ${tried}）: ${lastError?.message ?? '未知错误'}`,
  );
}

/**
 * 把已经打开的 Explorer 窗口切到前台。
 *
 * 为什么要单独做：`explorer.exe /n,<path>` 在交互式终端里会自己抢前台，但从
 * serve 这种后台进程里拉起时，Windows 的前台锁会让窗口落在浏览器后面——用户
 * 看起来就是「没有打开」。这里等新窗口出现后，按 LocationURL 找到它的 HWND，
 * ShowWindow(SW_RESTORE) + SetForegroundWindow。
 */
function activateExplorerWindow(absPath: string): void {
  // 置前只是锦上添花：安全软件 / 组策略可能拦 powershell.exe，spawn 会返回
  // UNKNOWN（Windows CreateProcess errno -4094）。这类失败绝不能影响「已打开」的结果。
  try {
    if (process.platform !== 'win32') return;
    const targetUrl = pathToFileURL(absPath).href;
    const script = String.raw`
$ErrorActionPreference = 'SilentlyContinue'
$target = $env:NX_PG_ACTIVATE_URL
if (-not $target) { exit 0 }
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class NxPgWin32 {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
}
"@
$sh = New-Object -ComObject Shell.Application
# 窗口可能晚于 explorer.exe 的 spawn 事件出现：重试几次
foreach ($delay in 300, 600, 1000, 1500) {
  Start-Sleep -Milliseconds $delay
  $w = @($sh.Windows() | Where-Object { $_.LocationURL -eq $target }) | Select-Object -Last 1
  if (-not $w) { $w = @($sh.Windows() | Where-Object { $_.LocationURL -like ($target + '*') }) | Select-Object -Last 1 }
  if (-not $w) { continue }
  $hwnd = [IntPtr]$w.HWND
  # SW_SHOW(5) 让 windowsHide 创建出来的隐藏窗也显形；SW_RESTORE(9) 取消最小化
  [NxPgWin32]::ShowWindow($hwnd, 5) | Out-Null
  [NxPgWin32]::ShowWindow($hwnd, 9) | Out-Null
  [NxPgWin32]::SetForegroundWindow($hwnd) | Out-Null
  if ([NxPgWin32]::IsWindowVisible($hwnd)) { break }
}
`;
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  const child = spawn(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-EncodedCommand', encoded],
    {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
      env: { ...process.env, NX_PG_ACTIVATE_URL: targetUrl },
    },
  );
  child.unref();
  child.on('error', () => {
    // 激活失败不影响「已打开」的事实；用户仍可从任务栏找到窗口
  });
  } catch {
    // powershell.exe 被安全软件/组策略拦截时 spawn 可能同步抛 UNKNOWN
  }
}

/** 解析一个真实存在的 shell；环境变量被写坏（比如 SHELL=unknown）时回退。 */
function resolveShell(): string {
  if (process.platform === 'win32') {
    const comSpec = process.env.ComSpec;
    if (comSpec && existsSync(comSpec)) return comSpec;
    return 'cmd.exe';
  }
  for (const candidate of [process.env.SHELL, '/bin/sh', '/bin/bash', '/usr/bin/sh', '/usr/bin/bash']) {
    if (candidate && existsSync(candidate)) return candidate;
  }
  return '/bin/sh';
}

/** 执行命令的 shell 包装（Windows cmd /d /s /c，其余 sh -c）。 */
export function execCommand(command: string): CommandSpec {
  const shell = resolveShell();
  if (process.platform === 'win32') {
    return [shell, ['/d', '/s', '/c', `"${command}"`]];
  }
  return [shell, ['-c', command]];
}

export function launchShell(command: string): void {
  const [shell, args] = execCommand(command);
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

// ---------- 网页标题抓取 ----------

const URL_TITLE_TIMEOUT_MS = 5000;
const URL_TITLE_MAX_BYTES = 512 * 1024;

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

function fromCodePointSafe(code: number): string {
  try {
    return String.fromCodePoint(code);
  } catch {
    return '';
  }
}

export function decodeHtmlEntities(text: unknown): string {
  return String(text ?? '')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => fromCodePointSafe(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => fromCodePointSafe(Number(dec)))
    .replace(/&([a-z]+);/gi, (m, name: string) => NAMED_ENTITIES[name.toLowerCase()] ?? m);
}

export function extractHtmlTitle(html: unknown): string {
  const match = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(String(html ?? ''));
  if (!match) return '';
  return decodeHtmlEntities(match[1]).replace(/\s+/g, ' ').trim().slice(0, 200);
}

export function detectHtmlCharset(contentType: unknown, headBytes: Buffer | string): string {
  const fromHeader = /charset\s*=\s*["']?([\w-]+)/i.exec(String(contentType ?? ''));
  if (fromHeader) return fromHeader[1]!;
  const head = Buffer.isBuffer(headBytes) ? headBytes.toString('latin1') : String(headBytes ?? '');
  const meta =
    /<meta[^>]+charset\s*=\s*["']?([\w-]+)/i.exec(head) ||
    /<meta[^>]+content\s*=\s*["'][^"']*charset\s*=\s*([\w-]+)/i.exec(head);
  return meta ? meta[1]! : 'utf-8';
}

export interface UrlTitleResult {
  url: string;
  title: string;
  status?: number;
  error?: string;
}

export async function fetchUrlTitle(url: string): Promise<UrlTitleResult> {
  if (!/^https?:\/\//i.test(url)) throw badInput('只支持 http(s) 网址');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), URL_TITLE_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      redirect: 'follow',
      signal: controller.signal,
      headers: { 'user-agent': 'Mozilla/5.0 (compatible; nx-pg url-title)' },
    });

    const chunks: Buffer[] = [];
    let size = 0;
    const reader = response.body?.getReader();
    if (reader) {
      while (size < URL_TITLE_MAX_BYTES) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        chunks.push(Buffer.from(value));
      }
      await reader.cancel().catch(() => undefined);
    }

    const buffer = Buffer.concat(chunks);
    const charset = detectHtmlCharset(response.headers.get('content-type'), buffer.subarray(0, 2048));
    let html: string;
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
      error: (error as { name?: string })?.name === 'AbortError' ? '请求超时' : String((error as Error)?.message ?? error),
    };
  } finally {
    clearTimeout(timer);
  }
}