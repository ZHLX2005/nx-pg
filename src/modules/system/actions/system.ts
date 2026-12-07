// system 域 actions：打开本地路径 / 执行命令 / 抓网页标题。
import { z } from 'zod';
import { existsSync, statSync } from 'node:fs';
import { action } from '../../../runtime/action-decorator.js';
import { ActionBase, type ActionInput } from '../../../runtime/action-base.js';
import { badInput, notFound } from '../../../core/errors/index.js';
import {
  execCommand,
  fetchUrlTitle,
  launchShell,
  normalizeTarget,
  openCommand,
  openWithSystem,
} from '../service.js';

const openInput = z.object({
  path: z.string().min(1).describe('本地路径 / 网址'),
  dry: z.boolean().default(false).describe('只查看将执行什么，不真的打开'),
});

export class SystemOpenAction extends ActionBase<typeof openInput> {
  @action({
    id: 'system.open',
    cli: ['system', 'open'],
    http: ['POST', '/api/system/open'],
    summary: '用系统默认程序打开本地文件 / 目录（浏览器不允许，由本机服务代劳）',
    input: openInput,
    render: (r) =>
      r.dry
        ? `将执行: ${r.command}`
        : `已用系统默认程序打开${r.kind === 'directory' ? '目录' : r.kind === 'url' ? '网址' : '文件'}: ${r.path}`,
  })
  override async run(ctx: ActionInput<this['_input']>) {
    const raw = ctx.path.trim();
    if (/^https?:\/\//i.test(raw)) {
      const [command, args] = openCommand(raw, false)[0]!;
      if (ctx.dry) return { path: raw, kind: 'url', dry: true, command: [command, ...args].join(' ') };
      const started = await openWithSystem(raw, false);
      return { path: raw, kind: 'url', pid: started.pid };
    }

    const abs = normalizeTarget(raw);
    if (!existsSync(abs)) throw notFound(`路径不存在: ${abs}`);
    const isDirectory = statSync(abs).isDirectory();
    const kind = isDirectory ? 'directory' : 'file';
    const [command, args] = openCommand(abs, isDirectory)[0]!;
    if (ctx.dry) return { path: abs, kind, dry: true, command: [command, ...args].join(' ') };
    const started = await openWithSystem(abs, isDirectory);
    return { path: abs, kind, pid: started.pid };
  }
}

const execInput = z.object({
  command: z.string().min(1).describe('要执行的 shell 命令'),
  dry: z.boolean().default(false).describe('只查看将执行的命令'),
});

export class SystemExecAction extends ActionBase<typeof execInput> {
  @action({
    id: 'system.exec',
    cli: ['system', 'exec'],
    http: ['POST', '/api/system/exec'],
    summary: '执行本机 shell 命令（浏览器不能直接执行，由本机服务代劳）',
    input: execInput,
    render: (r) => (r.dry ? `将执行: ${r.shellCommand}` : `已执行: ${r.command}`),
  })
  override async run(ctx: ActionInput<this['_input']>) {
    const command = ctx.command.trim();
    if (!command) throw badInput('command 必填');
    if (command.length > 4000) throw badInput('命令过长（上限 4000 字符）');
    const [shell, args] = execCommand(command);
    if (ctx.dry) return { command, dry: true, shell, args, shellCommand: [shell, ...args].join(' ') };
    launchShell(command);
    return { command, shell, started: true };
  }
}

const urlTitleInput = z.object({ url: z.string().min(1).describe('http(s) 网址') });

export class SystemUrlTitleAction extends ActionBase<typeof urlTitleInput> {
  @action({
    id: 'system.urlTitle',
    cli: ['system', 'url-title'],
    http: ['GET', '/api/system/url-title'],
    summary: '抓取网页标题（粘贴 URL 时自动补全标题用）',
    input: urlTitleInput,
    render: (r) => (r.title ? r.title : `未能获取标题（${r.error || r.status || '页面没有 title'}）`),
  })
  override async run(ctx: ActionInput<this['_input']>) {
    return fetchUrlTitle(ctx.url.trim());
  }
}