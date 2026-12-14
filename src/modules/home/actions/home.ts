// home 域 actions：面板启动上下文 / 自检 / 存储 / skill 安装与导出。
import { z } from 'zod';
import { action } from '../../../runtime/action-decorator.js';
import { ActionBase, type ActionInput } from '../../../runtime/action-base.js';
import { STORE_PATH } from '../../../core/paths.js';
import { badInput } from '../../../core/errors/index.js';
import * as service from '../service.js';

const empty = z.object({});

export class BootstrapAction extends ActionBase<typeof empty> {
  @action({
    id: 'home.bootstrap',
    cli: ['bootstrap', 'show'],
    http: ['GET', '/api/bootstrap'],
    summary: '一次取齐面板启动所需的全部上下文',
    input: empty,
  })
  override async run(_ctx: ActionInput<this['_input']>) {
    return service.bootstrap();
  }
}

export class RoutesAction extends ActionBase<typeof empty> {
  @action({
    id: 'home.routes',
    cli: ['routes'],
    http: ['GET', '/api/routes'],
    summary: '列出 CLI 命令与 HTTP 路由的对照表',
    input: empty,
    render: (r) => {
      const lines = [`共 ${r.count} 条命令（CLI ↔ HTTP 对照）`, ''];
      const width = Math.max(...r.routes.map((x: { cli: string }) => x.cli.length));
      for (const x of r.routes) {
        lines.push('  ' + x.cli.padEnd(width + 2) + (x.http || '(仅 CLI)') + '   ' + (x.summary || ''));
      }
      return lines.join('\n');
    },
  })
  override async run(_ctx: ActionInput<this['_input']>) {
    const { commandTable } = await import('../commands.js');
    const table = await commandTable();
    return {
      status: 'ok',
      count: table.length,
      routes: table.map((c) => ({
        id: c.id,
        module: c.module,
        cli: c.command,
        http: c.http ? `${c.http.method} ${c.http.path}` : null,
        summary: c.summary,
      })),
    };
  }
}

export class HealthAction extends ActionBase<typeof empty> {
  @action({
    id: 'home.health',
    cli: ['health'],
    http: ['GET', '/api/health'],
    summary: '自检：存储可读、命令表可生成、面板静态资源齐全',
    input: empty,
    render: (r) =>
      [
        r.status === 'ok' ? '正常' : '异常',
        ` · ${r.app} v${r.version} · ${r.commands} 条命令`,
        `\n存储: ${r.storePath}`,
        `\n面板资源: ${r.assets.ok ? `齐全（${r.assets.files} 个文件，主脚本 ${r.assets.entryBytes} 字节）` : r.assets.problems.join('；')}`,
      ].join(''),
  })
  override async run(_ctx: ActionInput<this['_input']>) {
    const { commandTable } = await import('../commands.js');
    const table = await commandTable();
    const b = await service.bootstrap();
    const { verifyWebAssets } = await import('../../../core/web-assets.js');
    const assets = verifyWebAssets();
    return {
      // 资源不全不算「正常」：面板会白屏，自检必须让人一眼看出来。
      status: assets.ok ? ('ok' as const) : ('degraded' as const),
      app: b.app.name,
      version: b.app.version,
      storePath: b.storePath,
      commands: table.length,
      assets: {
        ok: assets.ok,
        dir: assets.dir,
        problems: assets.problems,
        files: assets.manifest.files.length,
        entryBytes: assets.manifest.entry?.bytes ?? 0,
      },
    };
  }
}

/**
 * 面板静态资源清单 + 完整性自检。
 *
 * 为什么单独给一条命令：用户报「装完打不开、控制台报 SyntaxError」时，
 * 最快的分诊就是跑一次 `nx-pg assets`——
 *   · files/missing 说清「包和资源有没有一起发出去」（分发问题）；
 *   · entry.sha256 + entryBytes 给出主脚本的指纹，agent/用户可以拿浏览器
 *     实际下载到的字节比对（代理截断/篡改就是在这个指纹上露馅的）。
 */
export class AssetsAction extends ActionBase<typeof empty> {
  @action({
    id: 'home.assets',
    cli: ['assets'],
    http: ['GET', '/api/assets'],
    summary: '面板静态资源清单与完整性自检（缺哪些文件、主脚本指纹）',
    input: empty,
    render: (r) =>
      [
        r.ok ? '资源齐全' : `资源有问题：${r.problems.join('；')}`,
        `\n目录: ${r.dir}`,
        `\n文件: ${r.manifest.files.length} 个`,
        r.manifest.entry
          ? `主脚本: ${r.manifest.entry.path}（${r.manifest.entry.bytes} 字节，sha256 ${r.manifest.entry.sha256}）`
          : '主脚本: 缺失',
      ].join(''),
  })
  override async run(_ctx: ActionInput<this['_input']>) {
    const { verifyWebAssets } = await import('../../../core/web-assets.js');
    const report = verifyWebAssets();
    return {
      ok: report.ok,
      dir: report.dir,
      problems: report.problems,
      manifest: report.manifest,
    };
  }
}

export class StoreAction extends ActionBase<typeof empty> {
  @action({
    id: 'home.store',
    cli: ['store', 'path'],
    http: ['GET', '/api/store'],
    summary: '显示存储路径（可用环境变量覆盖）',
    input: empty,
    render: (r) => `${r.path}    （默认 ${r.default}）`,
  })
  override async run(_ctx: ActionInput<this['_input']>) {
    const b = await service.bootstrap();
    return { status: 'ok', path: b.storePath, default: STORE_PATH };
  }
}

const skillInstallInput = z.object({
  name: z.string().optional().describe('skill 名（默认 nx-pg）'),
  all: z.boolean().optional().describe('一次装齐 assets/ 下全部 skill（直接覆盖）'),
  to: z.string().optional().describe('安装到哪个目录（默认 ~/.claude/skills）'),
  force: z.boolean().optional().describe('覆盖已有目录'),
});

export class SkillInstallAction extends ActionBase<typeof skillInstallInput> {
  @action({
    id: 'home.skillInstall',
    cli: ['skill', 'install'],
    http: ['POST', '/api/skill/install'],
    summary: '把随包 skill 装到 ~/.claude/skills（--all 一次装齐全部并直接覆盖）',
    input: skillInstallInput,
    render: (r) => {
      if (Array.isArray(r.skills)) {
        const replaced = r.skills.filter((x: { replaced?: boolean }) => x.replaced).length;
        return (
          `全部 ${r.skills.length} 个 skill 已安装${replaced ? `（覆盖 ${replaced} 个）` : ''}:\n` +
          r.skills
            .map((x: { skipped?: boolean; replaced?: boolean; path: string }) => `  ${x.skipped ? '已是最新' : x.replaced ? '已覆盖' : '已安装'}: ${x.path}`)
            .join('\n')
        );
      }
      if (r.skipped) return `已是最新: ${r.path}`;
      if (r.status === 'conflict') return `冲突: ${r.path}（${r.count} 个文件不同；确认覆盖加 --force）`;
      return `${r.replaced ? '已替换' : '已安装'}: ${r.path}（${r.files} 个文件）`;
    },
  })
  override async run(ctx: ActionInput<this['_input']>) {
    const { installBundledSkill, installAllBundledSkills } = await import('../../../runtime/skill.js');
    if (ctx.all && ctx.name) throw badInput('--all 与 --name 互斥，只能给一个');
    if (ctx.all) return installAllBundledSkills({ to: ctx.to });
    return installBundledSkill({ name: ctx.name, to: ctx.to, force: ctx.force });
  }
}

const skillGetInput = z.object({
  ref: z.string().optional().describe('文档 ref（默认 SKILL.md）'),
  name: z.string().optional().describe('skill 名（默认 nx-pg）'),
  to: z.string().optional().describe('安装目录'),
  force: z.boolean().optional().describe('覆盖已有目录'),
});

export class SkillGetAction extends ActionBase<typeof skillGetInput> {
  @action({
    id: 'home.skillGet',
    cli: ['skill', 'get'],
    http: null,
    summary: '导出 skill 上下文（prefix + 文档 + install 状态，供外部 agent 复制）',
    args: ['ref'],
    input: skillGetInput,
    render: async (r) => {
      const { skillGetPrefix, skillGetInstallStatus } = await import('../../../runtime/skill.js');
      return [skillGetPrefix(r.skillName, r.ref), r.content, '', skillGetInstallStatus(r.install)].join('\n');
    },
  })
  override async run(ctx: ActionInput<this['_input']>) {
    const { getSkill } = await import('../../../runtime/skill.js');
    return getSkill({ ref: ctx.ref, name: ctx.name, to: ctx.to, force: ctx.force });
  }
}