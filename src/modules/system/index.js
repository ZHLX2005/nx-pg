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

function launch(command, args) {
  const child = spawn(command, args, { detached: true, stdio: 'ignore', windowsHide: true });
  // 不 await：打开文件本来就是「交出去就不管」，等它退出会阻塞 API。
  child.unref();
  child.on('error', () => {
    // 子进程启动失败（命令不存在等）不影响响应，CLI 侧可用 --dry 排查
  });
}

/** 平台分派：目录交给文件管理器，文件交给该类型的默认应用 */
export function openWithSystem(absPath, isDirectory) {
  for (const [command, args] of openCommand(absPath, isDirectory)) launch(command, args);
}

/** 把「要执行的命令」单独拆出来：`--dry` 与单测都靠它断言平台分派对不对 */
export function openCommand(absPath, isDirectory) {
  const platform = process.platform;
  if (platform === 'win32') {
    // 目录用 explorer（最稳）；文件用 rundll32 的 FileProtocolHandler，
    // 等价于资源管理器里双击——交给注册表登记的默认程序，且不经过 shell。
    return isDirectory
      ? [['explorer.exe', [absPath]]]
      : [['rundll32.exe', ['url.dll,FileProtocolHandler', absPath]]];
  }
  if (platform === 'darwin') return [['open', [absPath]]];
  return [['xdg-open', [absPath]]];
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
          openWithSystem(raw, false);
          return { path: raw, kind: 'url' };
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
        openWithSystem(abs, isDirectory);
        return { path: abs, kind };
      },
      render: (r) =>
        r.dry
          ? `将执行: ${r.command}`
          : `已用系统默认程序打开${r.kind === 'directory' ? '目录' : r.kind === 'url' ? '网址' : '文件'}: ${r.path}`,
    },
  ],
};
