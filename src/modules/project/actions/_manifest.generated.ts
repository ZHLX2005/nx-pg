// AUTO-GENERATED —— 由 scripts/gen-actions.mjs 生成，勿手改。
//
// 收录本目录下所有继承 ActionBase 的类。**加一条 action = 新建一个文件 +
// 跑 `pnpm gen`**；模块的 index.ts 不需要改。
// 新鲜度由 tests/unit/action-registry.test.mjs 对账。

import type { ActionBase } from '../../../runtime/action-base.js';
import type { Container } from '../../../runtime/container.js';
import { FsExistsAction } from './project.js';
import { FsMkdirAction } from './project.js';
import { FsReadAction } from './project.js';
import { FsReaddirAction } from './project.js';
import { FsRemoveAction } from './project.js';
import { FsRenameAction } from './project.js';
import { FsWriteAction } from './project.js';
import { RecentAddAction } from './project.js';
import { RecentListAction } from './project.js';
import { RecentRemoveAction } from './project.js';
import { WorkspaceAction } from './project.js';

/** 本模块的全部 action 类（容器按这个顺序建实例）。 */
export const ACTIONS: readonly (new (deps: Container) => ActionBase)[] = [
  FsExistsAction,
  FsMkdirAction,
  FsReadAction,
  FsReaddirAction,
  FsRemoveAction,
  FsRenameAction,
  FsWriteAction,
  RecentAddAction,
  RecentListAction,
  RecentRemoveAction,
  WorkspaceAction,
];

// 再导出类本身：前端 apiclient 的返回类型从这里 type-only 引用（实现即契约）。
export { FsExistsAction };
export { FsMkdirAction };
export { FsReadAction };
export { FsReaddirAction };
export { FsRemoveAction };
export { FsRenameAction };
export { FsWriteAction };
export { RecentAddAction };
export { RecentListAction };
export { RecentRemoveAction };
export { WorkspaceAction };
