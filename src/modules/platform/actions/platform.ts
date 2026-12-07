// 平台命令：serve / help / version（也是 action，只是不写 http）。
import { z } from 'zod';
import { readFileSync } from 'node:fs';
import { action } from '../../../runtime/action-decorator.js';
import { ActionBase, type ActionInput } from '../../../runtime/action-base.js';
import { APP_NAME, DEFAULT_PORT, storePathFromEnv } from '../../../core/paths.js';
import { commandEntry, helpEntries, renderHelp, type CommandEntry } from '../../../runtime/help.js';

const VERSION = (
  JSON.parse(readFileSync(new URL('../../../../package.json', import.meta.url), 'utf8')) as { version: string }
).version;

const serveInput = z.object({
  port: z.number().optional().describe('HTTP 端口（默认 7888）'),
  'no-open': z.boolean().optional().describe('不自动打开浏览器'),
  'allow-origin': z.string().optional().describe('跨域放行来源（逗号分隔，支持 * 通配；缺省放行全部）'),
});

export class ServeAction extends ActionBase<typeof serveInput> {
  @action({
    id: 'serve',
    cli: ['serve'],
    http: null,
    summary:
      '启动 Web 面板（默认 :7888；--port N 改端口；--no-open 不开浏览器；--allow-origin 收紧跨域来源；端口上已是本面板则直接打开它；NX_SERVE_NO_OPEN=1 全局不开浏览器）',
    input: serveInput,
  })
  override async run(ctx: ActionInput<this['_input']>): Promise<never> {
    const { startServer, shutdownServer } = await import('../../../runtime/server.js');
    const { openBrowser } = await import('../../../core/open.js');
    const { autoOpenEnabled, resolvePortConflict, describeOccupant } = await import('../../../core/serve-port.js');
    const host = '127.0.0.1';
    const desiredPort = ctx.port || DEFAULT_PORT;
    const canOpen = autoOpenEnabled(ctx['no-open'] === true);

    let server: Awaited<ReturnType<typeof startServer>>;
    try {
      server = await startServer({ port: desiredPort, host, allowOrigin: ctx['allow-origin'] });
    } catch (err) {
      if (!err || (err as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw err;
      const decision = await resolvePortConflict(desiredPort, APP_NAME, host);
      if (decision.action === 'reuse') {
        const addr = `http://${host}:${desiredPort}`;
        console.log(APP_NAME + ' 已在运行：' + addr);
        console.log('直接打开浏览器（不重复启动）；如需重启请先停掉旧实例');
        if (canOpen) openBrowser(addr);
        return new Promise<never>(() => undefined);
      }
      console.log(`端口 ${desiredPort} 已被占用（占用者: ${describeOccupant(decision.occupant)}），改用 ${decision.port}`);
      server = await startServer({ port: decision.port, host, allowOrigin: ctx['allow-origin'] });
    }

    const bound = server.address();
    const actualPort = typeof bound === 'object' && bound ? bound.port : desiredPort;
    const addr = `http://${host}:${actualPort}`;

    console.log(APP_NAME + ' · nx-pg v' + VERSION);
    console.log(`面板:   ${addr}`);
    console.log(`存储:   ${storePathFromEnv()}`);
    console.log('CLI:    ' + APP_NAME + ' help（每个按钮都有对应命令，agent 可加 --json）');
    console.log('按 Ctrl+C 停止');

    if (canOpen) openBrowser(addr);

    let stopping = false;
    const shutdown = () => {
      if (stopping) return;
      stopping = true;
      console.log('\n正在停止...');
      void shutdownServer(server).then(() => process.exit(0));
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
    return new Promise<never>(() => undefined);
  }
}

const helpInput = z.object({
  topic: z.string().optional().describe('模块名或命令组（如 home / skill）'),
});

export class HelpAction extends ActionBase<typeof helpInput> {
  @action({
    id: 'help',
    cli: ['help'],
    http: null,
    summary: '显示帮助（可跟模块名或命令组，如 nx-pg help project）',
    args: ['topic'],
    input: helpInput,
    render: (entries, ctx) =>
      renderHelp(entries as CommandEntry[], (ctx as { topic?: string } | undefined)?.topic),
  })
  override async run(ctx: ActionInput<this['_input']>): Promise<CommandEntry[]> {
    const { cliApp } = await import('../../../runtime/cli.js');
    return helpEntries(ctx.topic, cliApp.commands.map(commandEntry));
  }
}

const versionInput = z.object({});

export class VersionAction extends ActionBase<typeof versionInput> {
  @action({
    id: 'version',
    cli: ['version'],
    http: null,
    summary: '显示版本',
    input: versionInput,
    render: (v) => v,
  })
  override run(_ctx: ActionInput<this['_input']>): string {
    return VERSION;
  }
}