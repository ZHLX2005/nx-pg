// 模块注册表：所有功能域的 action 在此汇合。
import { ModuleBase } from './types/module.js';
import type { AnyModule } from './types/module.js';
import type { ZodBoundAction } from './action-decorator.js';
import { cliPathsOf } from './spec.js';
import { platformModule } from '../modules/platform/index.js';
import { homeModule } from '../modules/home/index.js';
import { sessionModule } from '../modules/session/index.js';
import { projectModule } from '../modules/project/index.js';
import { canvasModule } from '../modules/canvas/index.js';
import { systemModule } from '../modules/system/index.js';

export class Registry {
  private constructor(
    readonly modules: readonly AnyModule[],
    readonly actions: readonly ZodBoundAction[],
  ) {}

  static create(modules: readonly ModuleBase[]): Registry {
    const sorted = [...modules].sort((a, b) => (a.order ?? 100) - (b.order ?? 100));
    const actions: ZodBoundAction[] = sorted.flatMap((m) =>
      (m.actions || []).map((a) => ({ ...(a as object), module: m.id }) as ZodBoundAction),
    );

    const seenIds = new Set<string>();
    const seenCli = new Set<string>();
    const seenHttp = new Set<string>();
    for (const a of actions) {
      if (seenIds.has(a.id)) throw new Error('action id 重复: ' + a.id);
      seenIds.add(a.id);

      const paths = cliPathsOf(a);
      if (!paths.length) throw new Error(`action 没有声明 CLI 命令（Web 操作必须有 CLI 等价）: ${a.id}`);
      for (const path of paths) {
        const key = path.join(' ');
        if (seenCli.has(key)) throw new Error(`CLI 命令重复: ${key}（action ${a.id}）`);
        seenCli.add(key);
      }

      const http = a.http;
      if (http === undefined) {
        throw new Error(`action 的 http 未声明（纯 CLI 写 http: null，面板入口写 [METHOD, PATTERN]）: ${a.id}`);
      }
      if (http) {
        const [method, pattern] = http;
        const httpKey = method + ' ' + pattern;
        if (seenHttp.has(httpKey)) throw new Error(`HTTP 路由重复: ${httpKey}（action ${a.id}）`);
        seenHttp.add(httpKey);
      }

      if (!a.run) throw new Error(`action 缺少 run: ${a.id}`);
    }

    return new Registry(sorted, actions);
  }
}

export const MODULES = [
  platformModule,
  homeModule,
  sessionModule,
  projectModule,
  canvasModule,
  systemModule,
] as const;

export const registry = Registry.create(MODULES);
export const ACTIONS = registry.actions;

export type { ModuleBase };