// AUTO-GENERATED —— 由 scripts/gen-api-client.mjs（src/runtime/codegen.ts）生成，勿手改。
//
// 类型来自 zod schema（import type，zod 运行时不进浏览器包）；运行时校验在服务端
// （runtime/zod-bridge.ts，CLI 与 HTTP 共用同一份 schema）。传输层是手写的那一半：
// 调 createApiClient 时传入 api/client.ts 的 api() 即可。
// 重新生成：pnpm gen:api。新鲜度由 tests/unit/api-client.test.mjs 对账。

import type { z } from 'zod';
import type {
  CanvasActiveGetAction,
  CanvasActiveSetAction,
  CanvasDagAction,
  CanvasExportAction,
  CanvasInjectAction,
  CanvasInjectFetchAction,
} from '../../../modules/canvas/actions/_manifest.generated.js';
import type {
  AssetsAction,
  BootstrapAction,
  HealthAction,
  RoutesAction,
  SkillInstallAction,
  StoreAction,
} from '../../../modules/home/actions/_manifest.generated.js';
import type {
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
} from '../../../modules/project/actions/_manifest.generated.js';
import type {
  SessionPingAction,
  SessionReleaseAction,
  SessionRestoreGetAction,
  SessionRestoreSetAction,
  SessionStateAction,
} from '../../../modules/session/actions/_manifest.generated.js';
import type {
  SystemExecAction,
  SystemOpenAction,
  SystemUrlTitleAction,
} from '../../../modules/system/actions/_manifest.generated.js';

/** 传输层契约（手写的那一半）：返回 data（错误信封由 api() 拆好，失败即 throw）。 */
export interface Transport {
  request(method: string, path: string, body?: unknown): Promise<unknown>;
}

export interface ApiClient {
/** 面板静态资源清单与完整性自检（缺哪些文件、主脚本指纹） */
  assets(): Promise<Awaited<ReturnType<InstanceType<typeof AssetsAction>['run']>>>;
/** 一次取齐面板启动所需的全部上下文 */
  bootstrap(): Promise<Awaited<ReturnType<InstanceType<typeof BootstrapAction>['run']>>>;
/** 自检：存储可读、命令表可生成、面板静态资源齐全 */
  health(): Promise<Awaited<ReturnType<InstanceType<typeof HealthAction>['run']>>>;
/** 列出 CLI 命令与 HTTP 路由的对照表 */
  routes(): Promise<Awaited<ReturnType<InstanceType<typeof RoutesAction>['run']>>>;
/** 把随包 skill 装到 ~/.claude/skills（--all 一次装齐全部并直接覆盖） */
  skillInstall(input?: z.input<InstanceType<typeof SkillInstallAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof SkillInstallAction>['run']>>>;
/** 显示存储路径（可用环境变量覆盖） */
  store(): Promise<Awaited<ReturnType<InstanceType<typeof StoreAction>['run']>>>;
/** 页面心跳：申请/确认独占编辑权（首次 ping 的页面接管） */
  ping(input: z.input<InstanceType<typeof SessionPingAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof SessionPingAction>['run']>>>;
/** 页面卸载时释放独占编辑权（只有持有者能释放） */
  release(input: z.input<InstanceType<typeof SessionReleaseAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof SessionReleaseAction>['run']>>>;
/** 读取上次会话（已过滤掉磁盘上不存在的文件） */
  get(): Promise<Awaited<ReturnType<InstanceType<typeof SessionRestoreGetAction>['run']>>>;
/** 记录当前打开的文件列表与激活项（面板在 tab 变化时上报） */
  set(input?: z.input<InstanceType<typeof SessionRestoreSetAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof SessionRestoreSetAction>['run']>>>;
/** 查看当前编辑权持有者与在线页面数 */
  state(): Promise<Awaited<ReturnType<InstanceType<typeof SessionStateAction>['run']>>>;
/** 判断路径是否存在 */
  exists(input: z.input<InstanceType<typeof FsExistsAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof FsExistsAction>['run']>>>;
/** 建目录（递归） */
  mkdir(input: z.input<InstanceType<typeof FsMkdirAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof FsMkdirAction>['run']>>>;
/** 读取 .prg / 任意文件字节（query: path） */
  read(input: z.input<InstanceType<typeof FsReadAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof FsReadAction>['run']>>>;
/** 列目录条目（path 可选；空 = 工作目录） */
  readdir(input?: z.input<InstanceType<typeof FsReaddirAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof FsReaddirAction>['run']>>>;
/** 删除文件或目录（递归） */
  remove(input: z.input<InstanceType<typeof FsRemoveAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof FsRemoveAction>['run']>>>;
/** 重命名 / 移动 */
  rename(input: z.input<InstanceType<typeof FsRenameAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof FsRenameAction>['run']>>>;
/** 写入字节（body: { path, b64 }） */
  write(input: z.input<InstanceType<typeof FsWriteAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof FsWriteAction>['run']>>>;
/** 添加最近打开的文件（path 必填） */
  add(input: z.input<InstanceType<typeof RecentAddAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof RecentAddAction>['run']>>>;
/** 列出最近打开的 .prg 文件 */
  list(): Promise<Awaited<ReturnType<InstanceType<typeof RecentListAction>['run']>>>;
/** 从最近文件列表删除一条 */
  recentRemove(input: z.input<InstanceType<typeof RecentRemoveAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof RecentRemoveAction>['run']>>>;
/** 返回工作目录（workspace root） */
  workspace(): Promise<Awaited<ReturnType<InstanceType<typeof WorkspaceAction>['run']>>>;
/** 查看主面板当前激活的 prg（前端上报；未上报时返回空） */
  activeGet(): Promise<Awaited<ReturnType<InstanceType<typeof CanvasActiveGetAction>['run']>>>;
/** 上报主面板当前激活的 prg（前端自动调用；body: { path, name }） */
  activeSet(input: z.input<InstanceType<typeof CanvasActiveSetAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof CanvasActiveSetAction>['run']>>>;
/** 提交 md 多级列表 → 生成排版好的树 .prg（--- 分隔多块 dag；单行 = 独立节点） */
  dag(input?: z.input<InstanceType<typeof CanvasDagAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof CanvasDagAction>['run']>>>;
/** 读 .prg 结构化输出（--format md 层级文本可再导回；--format json 全量数据） */
  export(input: z.input<InstanceType<typeof CanvasExportAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof CanvasExportAction>['run']>>>;
/** 把 md 树注入面板当前打开的画布（不落盘；队列制，前端自动拉取） */
  inject(input?: z.input<InstanceType<typeof CanvasInjectAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof CanvasInjectAction>['run']>>>;
/** 取走注入队列全部条目（take-all；前端轮询调用） */
  fetch(): Promise<Awaited<ReturnType<InstanceType<typeof CanvasInjectFetchAction>['run']>>>;
/** 执行本机 shell 命令（浏览器不能直接执行，由本机服务代劳） */
  exec(input: z.input<InstanceType<typeof SystemExecAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof SystemExecAction>['run']>>>;
/** 用系统默认程序打开本地文件 / 目录（浏览器不允许，由本机服务代劳） */
  open(input: z.input<InstanceType<typeof SystemOpenAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof SystemOpenAction>['run']>>>;
/** 抓取网页标题（粘贴 URL 时自动补全标题用） */
  urlTitle(input: z.input<InstanceType<typeof SystemUrlTitleAction>['_input']>): Promise<Awaited<ReturnType<InstanceType<typeof SystemUrlTitleAction>['run']>>>;
}

export function createApiClient(transport: Transport): ApiClient {
  return {
    // action: home.assets
    async assets() {
      const path = `/api/assets`;
      return (await transport.request("GET", path)) as Awaited<ReturnType<InstanceType<typeof AssetsAction>['run']>>;
    },
    // action: home.bootstrap
    async bootstrap() {
      const path = `/api/bootstrap`;
      return (await transport.request("GET", path)) as Awaited<ReturnType<InstanceType<typeof BootstrapAction>['run']>>;
    },
    // action: home.health
    async health() {
      const path = `/api/health`;
      return (await transport.request("GET", path)) as Awaited<ReturnType<InstanceType<typeof HealthAction>['run']>>;
    },
    // action: home.routes
    async routes() {
      const path = `/api/routes`;
      return (await transport.request("GET", path)) as Awaited<ReturnType<InstanceType<typeof RoutesAction>['run']>>;
    },
    // action: home.skillInstall
    async skillInstall(input?: z.input<InstanceType<typeof SkillInstallAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof SkillInstallAction>['_input']>);
      const path = `/api/skill/install`;
      const body = { "name": inp["name"], "all": inp["all"], "to": inp["to"], "force": inp["force"] };
      return (await transport.request("POST", path, body)) as Awaited<ReturnType<InstanceType<typeof SkillInstallAction>['run']>>;
    },
    // action: home.store
    async store() {
      const path = `/api/store`;
      return (await transport.request("GET", path)) as Awaited<ReturnType<InstanceType<typeof StoreAction>['run']>>;
    },
    // action: session.ping
    async ping(input: z.input<InstanceType<typeof SessionPingAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof SessionPingAction>['_input']>);
      const path = `/api/session/ping`;
      const body = { "client": inp["client"] };
      return (await transport.request("POST", path, body)) as Awaited<ReturnType<InstanceType<typeof SessionPingAction>['run']>>;
    },
    // action: session.release
    async release(input: z.input<InstanceType<typeof SessionReleaseAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof SessionReleaseAction>['_input']>);
      const path = `/api/session/release`;
      const body = { "client": inp["client"] };
      return (await transport.request("POST", path, body)) as Awaited<ReturnType<InstanceType<typeof SessionReleaseAction>['run']>>;
    },
    // action: session.restore.get
    async get() {
      const path = `/api/session/restore`;
      return (await transport.request("GET", path)) as Awaited<ReturnType<InstanceType<typeof SessionRestoreGetAction>['run']>>;
    },
    // action: session.restore.set
    async set(input?: z.input<InstanceType<typeof SessionRestoreSetAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof SessionRestoreSetAction>['_input']>);
      const path = `/api/session/restore`;
      const body = { "files": inp["files"], "active": inp["active"] };
      return (await transport.request("POST", path, body)) as Awaited<ReturnType<InstanceType<typeof SessionRestoreSetAction>['run']>>;
    },
    // action: session.state
    async state() {
      const path = `/api/session/state`;
      return (await transport.request("GET", path)) as Awaited<ReturnType<InstanceType<typeof SessionStateAction>['run']>>;
    },
    // action: project.fs.exists
    async exists(input: z.input<InstanceType<typeof FsExistsAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof FsExistsAction>['_input']>);
      let path = `/api/project/fs/exists`;
      const q = new URLSearchParams();
      if (inp["path"] !== undefined) q.set("path", String(inp["path"]));
      const query = q.toString();
      if (query) path += (path.includes('?')) ? '&' + query : '?' + query;
      return (await transport.request("GET", path)) as Awaited<ReturnType<InstanceType<typeof FsExistsAction>['run']>>;
    },
    // action: project.fs.mkdir
    async mkdir(input: z.input<InstanceType<typeof FsMkdirAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof FsMkdirAction>['_input']>);
      const path = `/api/project/fs/mkdir`;
      const body = { "path": inp["path"] };
      return (await transport.request("POST", path, body)) as Awaited<ReturnType<InstanceType<typeof FsMkdirAction>['run']>>;
    },
    // action: project.fs.read
    async read(input: z.input<InstanceType<typeof FsReadAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof FsReadAction>['_input']>);
      let path = `/api/project/fs/read`;
      const q = new URLSearchParams();
      if (inp["path"] !== undefined) q.set("path", String(inp["path"]));
      const query = q.toString();
      if (query) path += (path.includes('?')) ? '&' + query : '?' + query;
      return (await transport.request("GET", path)) as Awaited<ReturnType<InstanceType<typeof FsReadAction>['run']>>;
    },
    // action: project.fs.readdir
    async readdir(input?: z.input<InstanceType<typeof FsReaddirAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof FsReaddirAction>['_input']>);
      let path = `/api/project/fs/readdir`;
      const q = new URLSearchParams();
      if (inp["path"] !== undefined) q.set("path", String(inp["path"]));
      const query = q.toString();
      if (query) path += (path.includes('?')) ? '&' + query : '?' + query;
      return (await transport.request("GET", path)) as Awaited<ReturnType<InstanceType<typeof FsReaddirAction>['run']>>;
    },
    // action: project.fs.remove
    async remove(input: z.input<InstanceType<typeof FsRemoveAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof FsRemoveAction>['_input']>);
      const path = `/api/project/fs/remove`;
      const body = { "path": inp["path"] };
      return (await transport.request("POST", path, body)) as Awaited<ReturnType<InstanceType<typeof FsRemoveAction>['run']>>;
    },
    // action: project.fs.rename
    async rename(input: z.input<InstanceType<typeof FsRenameAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof FsRenameAction>['_input']>);
      const path = `/api/project/fs/rename`;
      const body = { "from": inp["from"], "to": inp["to"] };
      return (await transport.request("POST", path, body)) as Awaited<ReturnType<InstanceType<typeof FsRenameAction>['run']>>;
    },
    // action: project.fs.write
    async write(input: z.input<InstanceType<typeof FsWriteAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof FsWriteAction>['_input']>);
      const path = `/api/project/fs/write`;
      const body = { "path": inp["path"], "b64": inp["b64"] };
      return (await transport.request("POST", path, body)) as Awaited<ReturnType<InstanceType<typeof FsWriteAction>['run']>>;
    },
    // action: project.recent.add
    async add(input: z.input<InstanceType<typeof RecentAddAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof RecentAddAction>['_input']>);
      const path = `/api/recent/add`;
      const body = { "path": inp["path"] };
      return (await transport.request("POST", path, body)) as Awaited<ReturnType<InstanceType<typeof RecentAddAction>['run']>>;
    },
    // action: project.recent.list
    async list() {
      const path = `/api/recent/list`;
      return (await transport.request("GET", path)) as Awaited<ReturnType<InstanceType<typeof RecentListAction>['run']>>;
    },
    // action: project.recent.remove
    async recentRemove(input: z.input<InstanceType<typeof RecentRemoveAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof RecentRemoveAction>['_input']>);
      const path = `/api/recent/remove`;
      const body = { "path": inp["path"] };
      return (await transport.request("POST", path, body)) as Awaited<ReturnType<InstanceType<typeof RecentRemoveAction>['run']>>;
    },
    // action: project.workspace
    async workspace() {
      const path = `/api/project/workspace`;
      return (await transport.request("GET", path)) as Awaited<ReturnType<InstanceType<typeof WorkspaceAction>['run']>>;
    },
    // action: canvas.active.get
    async activeGet() {
      const path = `/api/canvas/active`;
      return (await transport.request("GET", path)) as Awaited<ReturnType<InstanceType<typeof CanvasActiveGetAction>['run']>>;
    },
    // action: canvas.active.set
    async activeSet(input: z.input<InstanceType<typeof CanvasActiveSetAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof CanvasActiveSetAction>['_input']>);
      const path = `/api/canvas/active`;
      const body = { "path": inp["path"], "name": inp["name"] };
      return (await transport.request("POST", path, body)) as Awaited<ReturnType<InstanceType<typeof CanvasActiveSetAction>['run']>>;
    },
    // action: canvas.dag
    async dag(input?: z.input<InstanceType<typeof CanvasDagAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof CanvasDagAction>['_input']>);
      const path = `/api/canvas/dag`;
      const body = { "text": inp["text"], "file": inp["file"], "dir": inp["dir"], "name": inp["name"], "open": inp["open"] };
      return (await transport.request("POST", path, body)) as Awaited<ReturnType<InstanceType<typeof CanvasDagAction>['run']>>;
    },
    // action: canvas.export
    async export(input: z.input<InstanceType<typeof CanvasExportAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof CanvasExportAction>['_input']>);
      const path = `/api/canvas/export`;
      const body = { "file": inp["file"], "format": inp["format"], "dir": inp["dir"] };
      return (await transport.request("POST", path, body)) as Awaited<ReturnType<InstanceType<typeof CanvasExportAction>['run']>>;
    },
    // action: canvas.inject
    async inject(input?: z.input<InstanceType<typeof CanvasInjectAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof CanvasInjectAction>['_input']>);
      const path = `/api/canvas/inject`;
      const body = { "text": inp["text"], "file": inp["file"], "dir": inp["dir"] };
      return (await transport.request("POST", path, body)) as Awaited<ReturnType<InstanceType<typeof CanvasInjectAction>['run']>>;
    },
    // action: canvas.inject.fetch
    async fetch() {
      const path = `/api/canvas/inject`;
      return (await transport.request("GET", path)) as Awaited<ReturnType<InstanceType<typeof CanvasInjectFetchAction>['run']>>;
    },
    // action: system.exec
    async exec(input: z.input<InstanceType<typeof SystemExecAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof SystemExecAction>['_input']>);
      const path = `/api/system/exec`;
      const body = { "command": inp["command"], "dry": inp["dry"] };
      return (await transport.request("POST", path, body)) as Awaited<ReturnType<InstanceType<typeof SystemExecAction>['run']>>;
    },
    // action: system.open
    async open(input: z.input<InstanceType<typeof SystemOpenAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof SystemOpenAction>['_input']>);
      const path = `/api/system/open`;
      const body = { "path": inp["path"], "dry": inp["dry"] };
      return (await transport.request("POST", path, body)) as Awaited<ReturnType<InstanceType<typeof SystemOpenAction>['run']>>;
    },
    // action: system.urlTitle
    async urlTitle(input: z.input<InstanceType<typeof SystemUrlTitleAction>['_input']>) {
      const inp = input ?? ({} as z.input<InstanceType<typeof SystemUrlTitleAction>['_input']>);
      let path = `/api/system/url-title`;
      const q = new URLSearchParams();
      if (inp["url"] !== undefined) q.set("url", String(inp["url"]));
      const query = q.toString();
      if (query) path += (path.includes('?')) ? '&' + query : '?' + query;
      return (await transport.request("GET", path)) as Awaited<ReturnType<InstanceType<typeof SystemUrlTitleAction>['run']>>;
    },
  };
}
