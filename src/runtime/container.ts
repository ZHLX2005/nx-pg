// IoC 容器：依赖的注册与解析都在这里，业务代码只声明「我需要什么」。
//
// 为什么需要它：加一条 action 零登记（新文件 → gen:actions → 模块自动装配）；
// 依赖不在 action 构造函数里点名，测试可以换一整个容器。
import { store as defaultStore, type StoreManager } from '../core/store.js';

/** 项目级依赖清单：key → 类型。新依赖在此加字段（或各域 declare module 合并）。 */
export interface DependencyMap {
  /** 多文件 JSON store 管理器（action 里 this.deps.get('store').open('x.json')）。 */
  store: StoreManager;
}

export class Container {
  private readonly providers = new Map<keyof DependencyMap, unknown>();

  register<K extends keyof DependencyMap>(key: K, value: DependencyMap[K]): this {
    this.providers.set(key, value);
    return this;
  }

  get<K extends keyof DependencyMap>(key: K): DependencyMap[K] {
    if (!this.providers.has(key)) {
      throw new Error(`依赖未注册: ${String(key)}（已注册: ${[...this.providers.keys()].join(', ') || '无'}）`);
    }
    return this.providers.get(key) as DependencyMap[K];
  }

  create<T>(cls: new (deps: Container) => T): T {
    return new cls(this);
  }
}

export const container = new Container().register('store', defaultStore);