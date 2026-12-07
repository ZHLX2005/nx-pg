// 编程入口：供其他工具 / agent 以库方式调用。
export * as errors from './core/errors/index.js';
export { store, createStore, FileStore, StoreManager } from './core/store.js';
export * as workspace from './core/workspace.js';

export { PlatformModule, platformModule } from './modules/platform/index.js';
export { HomeModule, homeModule } from './modules/home/index.js';
export { SessionModule, sessionModule } from './modules/session/index.js';
export { ProjectModule, projectModule } from './modules/project/index.js';
export { CanvasModule, canvasModule } from './modules/canvas/index.js';
export { SystemModule, systemModule } from './modules/system/index.js';

export { Registry, registry, MODULES, ACTIONS } from './runtime/registry.js';
export { ApiRouter } from './runtime/api.js';
export { PanelServer, startServer } from './runtime/server.js';
export { CliApp, runCli } from './runtime/cli.js';
export { Container, container } from './runtime/container.js';
export { ActionBase, type ActionInput, type ActionRunMeta } from './runtime/action-base.js';
export { action, zodActionsOf } from './runtime/action-decorator.js';