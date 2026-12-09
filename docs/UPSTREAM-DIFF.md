# nx-pg ↔ project-graph 差异清单（上游迁移保护清单）

> 用途：nx-pg 的前端是从 project-graph 整目录拷贝后改的。这份文档回答两个问题——
> ① 上游更新时，哪些文件不能直接覆盖（会被冲掉 nx-pg 自己的功能）；
> ② 上游更新里，哪些改动值得/可以直接搬进来。
>
> 维护规则：**改了共享文件或新增特化，必须同步更新本文档**；深挖单个特化的设计取舍见
> `.claude/skills/diff-log/references/A01~A06`。

## 0. 先记住三个基点

| 名称 | 值 | 说明 |
| --- | --- | --- |
| **BASE** | project-graph `c8f64c19`（2026-09-14） | nx-pg 的前端就是从这个 commit 拷贝的。已用 `theme-mode-switch.tsx`、`ui/input.tsx`、`ui/sidebar.tsx`、`global-menu-content.tsx`、`ControllerPenStrokeDrawing.tsx` 等未改动文件交叉验证 |
| **NX** | nx-pg 当前工作树 | 前端在 `src/web/frontend/app/src`，Tauri shim 在 `src/web/frontend/app/shims` |
| **UP** | project-graph `f4256071`（2026-12-03，本机参考仓库 HEAD） | 上游已经领先 BASE 205 个文件；**直接拿 NX 和 UP 比会把上游更新误算成 nx-pg 的改动**（例如 `GlobalMenu.tsx` 朴素 diff 1164 行，实际 nx-pg 只改了 20 行） |

**行尾陷阱**：部分被重写过的文件是 LF，原版是 CRLF。所有 diff 统计必须带
`--strip-trailing-cr`（或 `git diff -w`），否则会把整文件当成改动。

## 1. 总览

| 指标 | 数量 |
| --- | --- |
| BASE 前端文件 | 646 |
| NX 前端文件 | 455 |
| 两边都有 | 425 |
| 仅 BASE（未迁移/已删） | 221 |
| 仅 NX（新增文件/目录） | 30 |
| 共享文件里 NX 改过内容 | 100（剔除 AI 桩、扩展、platejs UI 后约 **52**） |
| 上游 BASE→UP 改过 | 205 |
| ├ 与 NX 共享且 NX 未改（**可直接回灌**） | 76 |
| ├ 与 NX 共享且 NX 也改（**三方合并**） | 41 |
| └ NX 没有（按需新建/不做） | 88 |

复现命令（Git Bash；把上游路径换成自己的 clone）：

```bash
UPSTREAM=/d/a_other/nxkvrepo/project-graph
BASE=c8f64c19

# 1) 解出 BASE 快照（不要写进仓库）
mkdir -p /tmp/pgbase && git -C "$UPSTREAM" archive $BASE app/src | tar -x -C /tmp/pgbase

# 2) nx-pg 自己改了什么（忽略行尾）
diff -rq /tmp/pgbase/app/src src/web/frontend/app/src
diff -u --strip-trailing-cr /tmp/pgbase/app/src/<路径> src/web/frontend/app/src/<路径>

# 3) 上游 BASE..HEAD 改了哪些（真正要评估回灌的集合）
git -C "$UPSTREAM" diff --name-only $BASE..HEAD -- app/src
```

## 2. A. nx-pg 独占新增（上游没有，不会被覆盖）

这些文件上游不存在，**上游更新不会碰到它们**；风险只在于自己重构时误删。

### 2.1 前端交互 / UI / 会话

| 文件 | 作用 | 入口 |
| --- | --- | --- |
| `components/startup-panel.tsx` | Web 启动页（最近文件 / 新建 / 设置），取代原版「自动建空草稿 + WelcomeWindow」 | 无工程且 `bootReady` 时渲染；`?open=` 时不显示 |
| `components/open-file-dialog.tsx` | 工作区 `.prg` 列表 + 从本地导入（浏览器无原生打开框） | `Ctrl+O`、启动页、`openFileDialogAtom` |
| `components/stage-status-bar.tsx` | 左下角状态栏：缩放 / 节点 / 连线 / 选中 / FPS / 上限 | 挂载即渲染 |
| `sub/SettingsWindow.tsx` | 最小设置面板（主题 / 网点 / FPS / 手柄死区 / 自动保存 / 会话恢复） | `S-!`、启动页齿轮、`createSubWindow` |
| `sub/KeyBindsSettingsWindow.tsx` | 快捷键设置：录键 / 启用 / 重置 / 冲突提示 | 命令 `openKeyBindsSettings`、设置页按钮 |
| `sub/WorkspaceFilesWindow.tsx` | 工作区文件浏览器：目录树、双击打开、新建/重命名/删除 | 命令 `openWorkspaceFiles`、dockedLeft |
| `core/service/SessionLease.ts` | 单标签页编辑租约（防两个 tab 互相覆盖保存） | `main.tsx` 启动；CLI `session ping/state` |
| `core/service/SessionRestore.ts` | 上次会话恢复（打开的文件 + 激活项） | `main.tsx`、设置 `restoreLastSession` |
| `core/service/CanvasActiveReporter.ts` | 面板激活文件上报（`canvas active` 数据源） | `main.tsx`、`POST /api/canvas/active` |
| `core/service/CanvasInjectPoller.ts` | 2s 轮询注入队列，把 CLI 生成的树注入当前画布 | `main.tsx`、`canvas inject` |
| `core/service/controlService/GamepadService.ts` | 手柄：摇杆驾驶相机 + 按键映射 | `main.tsx`、设置 `gamepadDeadzone` |
| `core/service/excludedCommands.ts` | 被排除命令的集中名单（AI/扩展/协作/关于/桌面窗口） | CommandPalette、快捷键设置 |
| `core/service/shortcutKeysGroups.tsx` | 快捷键分组纯数据（从原版 `keybinds.tsx` 抽出） | 快捷键设置、文件夹树生成 |
| `core/service/controlService/controller/concrete/LeftButtonModeSwitch.tsx` | 单 `c` 键切换左键「创建 ↔ 连线/删除」+ HUD | 画布内按 `c` |
| `utils/textNodeAction.js` | 文本节点动作行识别（路径 / URL / `!命令`） | `TextNode` 渲染与点击 |
| `utils/textNodeActionLayout.tsx` | 动作条几何 / 字号 / 命中矩形 | 渲染与 `ControllerNodeEdit` |
| `utils/localPathTarget.js` | 本地绝对路径判定（纯 JS，Node 单测直接 import） | 被 `textNodeAction.js` 使用 |
| `utils/urlTitle.tsx` | 粘贴 URL 后抓网页标题并补全节点标题 | `copyEngineText` → `/api/system/url-title` |
| `selftest.ts` | `?selftest=1` 页面内合成事件跑完整交互管线 | URL 参数 |

### 2.2 浏览器适配层

| 位置 | 作用 |
| --- | --- |
| `src/web/frontend/app/shims/api-core.ts` | `@tauri-apps/api/{core,path,window,app,event,image,dpi}` → 浏览器/server 等价物；多窗口、事件、路径等降级 |
| `src/web/frontend/app/shims/plugin-fs.ts` | 文件读写 → `/api/project/fs/*`（workspace 白名单） |
| `src/web/frontend/app/shims/plugin-dialog.ts` | 打开/保存对话框 → 工作区选择（save 自动起名） |
| `src/web/frontend/app/shims/plugin-clipboard-manager.ts` | 文本/图片写剪贴板 → `navigator.clipboard`，失败降级下载 |
| `src/web/frontend/app/shims/plugin-shell.ts` | 外链 → `window.open`；本地路径 → `/api/system/open` |
| `src/web/frontend/app/shims/plugin-store.ts` | LazyStore → `localStorage` |
| `src/web/frontend/app/shims/plugin-os.ts` | `navigator.userAgent` 判平台，`isWeb = true` |
| `src/web/frontend/app/shims/plugin-global-shortcut.ts` | 系统级全局快捷键：全部 no-op（需求明确不做） |
| `src/web/frontend/app/shims/plugin-updater.ts` | 自动更新：`check() → null` |
| `src/web/frontend/app/shims/plugin-window-state.ts` | 窗口状态：no-op |
| `src/web/frontend/app/shims/plugin-deep-link.ts` / `plugin-cli.ts` | deep-link / 启动参数：空实现 |
| `src/web/frontend/app/shims/plugin-http.ts` | 直接用浏览器 `fetch` |
| `src/web/frontend/app/shims/tauri-plugin-system-info-api.ts` | `cpuInfo` → `navigator.hardwareConcurrency` |
| `core/environment/browserGestureGuard.ts` | 屏蔽浏览器前进/后退（侧键、Alt+←/→、Backspace）、右键拖动、原生右键菜单 |
| `react-i18next-stub.ts` | react-i18next 薄 shim；`t()` 委托真 i18next + 跨 namespace 兜底（默认中文） |
| `platejs-shim/**` | `platejs` / `platejs/react` 最薄 stub（富文本编辑器未迁移） |
| `virtual/original-class-name.ts` | `unplugin-original-class-name` 的替代 |
| `vite.config.js` | 上述 alias、`nx-pg-original-class-name` 本地插件、`keepNames`、`@` 别名、target es2022 |
| `tsconfig.json` | `experimentalDecorators`、`@` paths |

### 2.3 后端 / CLI（原版没有，独立于上游前端）

| 目录 | 内容 |
| --- | --- |
| `src/runtime/**` | `@action` + zod 契约、Registry、CLI 解析、HTTP 路由、静态服务器、CORS、codegen、help、skill 安装 |
| `src/core/**` | workspace 白名单、多文件 JSON store、开浏览器、端口协商、事件总线、错误类型 |
| `src/modules/**` | 6 个域 / 34 个 action：`platform` `home` `session` `project` `canvas` `system` |
| `bin/pg.mjs` | 可执行入口 → `dist/runtime/cli.js` |
| `scripts/**` | `dev.mjs`、`gen-actions.mjs`、`gen-api-client.mjs`、`link-local.mjs` |
| `tests/**` | Node 单测 + `smoke.mjs` |
| `assets/nx-pg/**` | 随包 skill（`skill install`） |

### 2.4 死文件 / 遮蔽风险（不是功能，更新上游时注意别混进来）

| 文件 | 状态 |
| --- | --- |
| `core/service/controlService/controller/concrete/ControllerKeyboardOnly.tsx` | 2 行 stub，`Controller.tsx` 里的引用已注释 → 无引用，可删 |
| `core/stageObject/StageEntity.tsx`、`core/stageObject/entity/Section.tsx` | 2 行 stub，旧路径 import 已注释 → 可删 |
| `core/service/collaboration/CollaborationService.ts` | 6 行 stub，与保留的原版 `CollaborationService.tsx`（610 行）**同目录同名不同扩展**；模块解析优先 `.ts`，等于把真实现遮蔽了。当前没有调用方，但上游同名文件更新时不要误删/误拷 |
| `core/extension/Extension.ts`、`ExtensionObjectRegistry.ts` | 扩展系统空壳；上游 `core/extension/**` 整体不做 |

## 3. B. 共享文件里 nx-pg 的改动（**真正的覆盖风险**）

按「上游若直接覆盖会丢什么」排序。所有文件都同时存在于 BASE 和 NX。

### 3.1 高危：行为语义改了，覆盖即丢功能

| 文件 | nx-pg 改了什么 | 上游 9/14 后也改过 |
| --- | --- | --- |
| `App.tsx` | 主题 watch 改为**无环两级**（`themeMode→theme→界面`，绝不回写 `lightTheme/darkTheme`）；无工程时渲染 `StartupPanel`/`OpenFileDialog`；挂 `StageStatusBar`；删右上角窗口按钮与窗口状态链 | 是 |
| `main.tsx` | 重写 Web 启动序列：砍 CLI/auth/extension/deep-link，保留 i18n/manager；`/api/health` 心跳、`?minimal`/`?app` 分流、server 最近文件恢复、手柄启动 | 是 |
| `core/service/Settings.tsx` | `restoreLastSession=true`、`wrapImageInGroup=true`；`globalMenuConfig` 删 AI/扩展/关于/窗口级/协作/deep-link/画笔颜色，加 `openWorkspaceFiles`；存档含已删菜单项时整体重置 | 是 |
| `core/service/controlService/shortcutKeysEngine/shortcutKeysRegister.tsx` | Ctrl+O → `OpenFileDialog`；新增 `openWorkspaceFiles` / `openKeyBindsSettings`；备份/配置/缓存目录改到 workspace；AI/Onboarding 窗口改 stub | 是 |
| `core/service/controlService/controller/concrete/ControllerNodeEdit.tsx` | 动作条**双击改单击**：mousedown 记录、mouseup 判位移 ≤6px、350ms 去重、Ctrl/空格排除；双击命中动作条直接吞掉 | 是 |
| `core/stage/stageObject/entity/TextNode.tsx` | `getActionStripHeight()` 计入碰撞盒与自动尺寸（否则单击会穿透画布） | 是 |
| `core/render/canvas2d/entityRenderer/textNode/TextNodeRenderer.tsx` | 新增 `renderNodeAction`（虚线动作条 + hover 高亮 + 「单击打开/执行」） | 是 |
| `core/Project.tsx` | save 前加 `SessionLease.isActive()` 守卫；移除 `aiEngine`；新增 `leftButtonModeSwitch` | 是 |
| `core/stage/stageObject/tools/entityDetailsManager.tsx` | 去掉 plate 依赖，保留 `detailsToMarkdown` / `markdownToDetails` / `getBeSearchingText` 等纯数据 API | 是 |
| `sub/NodeDetailsWindow.tsx` | 用 textarea + Markdown 转换替代 plate 编辑；签名 `(initialDetails, onSave, project)` | 是 |
| `core/ProjectOwnership.ts` | 跨进程 ownership 锁 / Tauri invoke 整体去掉，保留最小 `ProjectOwnershipLifecycle`（`Project.tsx` 依赖其形状） | 是 |

### 3.2 中危：web 适配或局部功能，合并时逐段看

| 文件 | nx-pg 改了什么 | 上游也改 |
| --- | --- | --- |
| `utils/externalOpen.tsx` | 新增 `openPathTarget`；`runCommand` 走 `/api/system/exec`；本地路径走 `/api/system/open` 并回显结果，不再经 Tauri shim | 否 |
| `core/service/dataManageService/imageNodeFactory.ts` | 重建图片节点：量尺寸、`addAttachment`、真正入台（原 stub 不入台且 100×100） | 否 |
| `core/service/dataManageService/copyEngine/copyEngineImage.tsx` | Web Clipboard 读图：try/catch 权限错误、png 优先、返回 boolean | 否 |
| `core/service/dataManageService/copyEngine/copyEngine.tsx` | AUTO 模式在 web 直接走 Web Clipboard；贴图成功不再追加文字节点 | 是 |
| `core/service/dataManageService/copyEngine/copyEngineText.tsx` | 绝对路径直接作为正文（不再 emoji + filename 图标）；URL 节点异步补标题 | 否 |
| `core/service/dataManageService/dragFileIntoStageEngine/dragFileIntoStageEngine.tsx` | 拖入文件直接生成路径正文；相对路径为空时降级绝对路径 | 是 |
| `ProjectTabs.tsx` | 双击 tab 重命名：磁盘 rename → 更新 uri → 同步 recent | 是 |
| `sub/RecentFilesWindow.tsx` | 递归导入 `read_folder_recursive` → 前端 BFS `readDir` | 是 |
| `core/service/QuickSettingsManager.tsx` | 默认快捷设置换 web 高频项；读取时过滤 stealth/debug/隐私/窗口收窄等已删项（迁移旧 localStorage） | 是 |
| `core/loadAllServices.tsx` | 移除 AIEngine/CollaborationService；注册 `LeftButtonModeSwitch` | 是 |
| `core/service/controlService/controller/ControllerClass.tsx` | 鼠标移出窗口不再闪红边（删除 `ViewOutlineFlashEffect`，保留各控制器收尾） | 是 |
| `core/service/controlService/controller/Controller.tsx` | 单 `c` 键 → `leftButtonModeSwitch.onPressC()` | 是 |
| `core/render/canvas2d/renderer.tsx` | 渲染左键模式 HUD；协作服务缺失时跳过远程光标 | 是 |
| `core/render/canvas2d/entityRenderer/EntityRenderer.tsx` | 删除节点/分组详情右上角小按钮 | 是 |
| `core/subWindowOpen.ts` | 无工程时 docked 子窗降级为 floating（避免渲染在启动页底下） | 否 |
| `core/service/dataFileService/AutoSaveBackupService.tsx` | `SessionLease` 失效时跳过自动保存（防双页互相覆盖） | 是 |
| `core/service/dataFileService/RecentFileManager.tsx` | 最近文件同步一份到 server `/api/recent/add`，供 CLI/agent 读取 | 否 |
| `sub/WelcomeWindow.tsx` | 删公告/教程/AMD 警告/桌面 slogan；保留新建/打开入口 | 是 |
| `sub/TextImportWindow.tsx` | 整窗退化为空实现 | 否 |
| `sub/CollaborationWindow.tsx` | 整窗退化为 `{open,close,closeAll}` | 否 |
| `core/service/GlobalMenu.tsx` | 协作窗口改空实现；打开工程目录失败时复制路径 + toast 兜底 | 是 |
| `components/context-menu-content.tsx` | 删 `setPenStrokeColor`（涂鸦排除）；恢复 ColorWindow / 打开颜色管理 | 否 |
| `CommandPalette.tsx` | 用 `excludedCommands.isExcludedCommand` 过滤已删命令 | 是 |
| `core/service/controlService/shortcutKeysEngine/KeyBindsUI.tsx` | comlink proxy → identity；双击 Esc 清空序列键前缀 | 否 |
| `core/service/controlService/controller/concrete/utilsControl.tsx` | `NodeDetailsWindow` 调用改传 `project`；跳过 `syncAssociationManager.syncFrom` | 是 |
| `utils/path.tsx` | `Path.sep` 固定 `/`；`dirPath` 同时识别 `\` 与 `/` | 否 |
| `css/index.css` | `@source "../"`；删 AI markdown 样式 | 是 |
| `locales/zh_CN.yml` | 补 nx-pg 新增命令/窗口文案 | 是 |

### 3.3 低危：裁剪 / 兼容 / 格式噪声

| 文件 | 说明 |
| --- | --- |
| `core/service/SettingsIcons.tsx` | lucide 版本差异：替换缺失图标（`Mouse` → `MousePointerClick` 等） |
| `utils/keyDisplay.tsx` | 新增 `isKeyBindOverlap`（序列前缀冲突、空键位不冲突） |
| `components/toolbar-content.tsx` | 修复「选择」按钮写错模式值（`connectAndCut` → `selectAndMove`） |
| `sub/KeyboardRecentFilesWindow.tsx` | 删调试 toast |
| `core/subWindowOpenModes.ts` | 注册 `WorkspaceFilesWindow: dockedLeft` |
| `core/service/dataGenerateService/generateFromFolderEngine/GenerateFromFolderEngine.tsx` | `shortcutKeysGroups` 改从新路径 import |
| `sub/TagWindow.tsx`、`sub/ReferencesWindow.tsx`、`sub/OutlineWindow.tsx`、`sub/NewExportPngWindow.tsx`、`sub/ExportPngWindow.tsx`、`components/tab-context-menu.tsx`、`components/floating-tabs.tsx`、`sub/FindWindow.tsx` | 仅 lucide import 折行 / 空格，无逻辑改动——**可以视为未改** |

> AI 存根（`aiEngine/**` 13 个文件、`AIWindow.tsx`、`AIToolsWindow.tsx`）、`AuthClient.tsx`、
> `Telemetry.tsx`、`core/extension/ExtensionManager.tsx`、platejs 的 `components/ui/**` 与
> `components/editor/**`：都是「整块功能不做」的桩/删，不属于需要在合并时保全的功能逻辑。

## 4. C. 双方都改过的 41 个文件（必须三方合并）

这些文件 NX 改了、上游 9/14 之后也改了。**不能整文件覆盖**。每行给出上游最后一次改动主题，
合并时以它为线索判断上游改的是什么。

| 文件 | 上游最后一次改动 |
| --- | --- |
| `App.tsx` | fix: 显示窗口穿透的实际退出快捷键 |
| `ProjectTabs.tsx` | fix: 调整顶部标签栏间距并让空白区域透传舞台交互 |
| `components/editor/plugins/code-block-kit.tsx` | feat: v4.2.6-dev 渲染、控制器与界面改进及文档更新 |
| `components/floating-tabs.tsx` | feat: refine macOS window controls and release v4.2.6-alpha1 |
| `components/ui/context-menu.tsx` | feat: v4.2.6-dev 渲染、控制器与界面改进及文档更新 |
| `components/ui/field.tsx` | feat: refine macOS window controls and release v4.2.6-alpha1 |
| `components/ui/menubar.tsx` | feat: v4.2.6-dev 渲染、控制器与界面改进及文档更新 |
| `components/ui/tabs.tsx` | feat: v4.2.6-dev 渲染、控制器与界面改进及文档更新 |
| `core/Project.tsx` | fix: 恢复右侧快捷设置栏及显示开关联动 |
| `core/ProjectOwnership.ts` | feat: v4.2.6-dev 渲染、控制器与界面改进及文档更新 |
| `core/extension/ExtensionManager.tsx` | fix: 首次启动时扩展目录非递归创建导致启动链中断 |
| `core/loadAllServices.tsx` | feat:支持音频视频文件拖入 |
| `core/render/canvas2d/entityRenderer/EntityRenderer.tsx` | feat: v4.2.6-dev 渲染、控制器与界面改进及文档更新 |
| `core/render/canvas2d/entityRenderer/textNode/TextNodeRenderer.tsx` | fix: 修复画布缩放、节点编辑圆角与连线显示 |
| `core/render/canvas2d/renderer.tsx` | perf: 跳过视野外的搜索高亮绘制 |
| `core/service/AuthClient.tsx` | feat: v4.2.6-dev 渲染、控制器与界面改进及文档更新 |
| `core/service/GlobalMenu.tsx` | feat: v4.2.6-dev 渲染、控制器与界面改进及文档更新 |
| `core/service/QuickSettingsManager.tsx` | feat: 支持自定义全局快捷键 |
| `core/service/Settings.tsx` | fix: 迁移旧版全局快捷键开关 |
| `core/service/SettingsIcons.tsx` | feat: 支持自定义全局快捷键 |
| `core/service/controlService/controller/Controller.tsx` | feat: v4.2.6-dev 渲染、控制器与界面改进及文档更新 |
| `core/service/controlService/controller/ControllerClass.tsx` | feat: v4.2.6-dev 渲染、控制器与界面改进及文档更新 |
| `core/service/controlService/controller/concrete/ControllerEntityCreate.tsx` | fix: 修复画布缩放、节点编辑圆角与连线显示 |
| `core/service/controlService/controller/concrete/ControllerNodeEdit.tsx` | fix:选中之后双击才播放而非直接播放 |
| `core/service/controlService/controller/concrete/utilsControl.tsx` | fix: 修复画布缩放、节点编辑圆角与连线显示 |
| `core/service/controlService/shortcutKeysEngine/shortcutKeysRegister.tsx` | feat: v4.2.6-dev 渲染、控制器与界面改进及文档更新 |
| `core/service/dataFileService/AutoSaveBackupService.tsx` | feat: v4.2.6-dev 渲染、控制器与界面改进及文档更新 |
| `core/service/dataManageService/aiEngine/AIEngine.tsx` | feat(ai): 支持自定义 AI 请求头并修复 Tauri 下的请求体/请求头处理 |
| `core/service/dataManageService/aiEngine/BuiltInToolExecutors.tsx` | 同上 |
| `core/service/dataManageService/copyEngine/copyEngine.tsx` | feat:支持音频视频文件拖入 |
| `core/service/dataManageService/dragFileIntoStageEngine/dragFileIntoStageEngine.tsx` | feat:支持音频视频文件拖入 |
| `core/stage/stageObject/entity/TextNode.tsx` | fix: 修复画布缩放、节点编辑圆角与连线显示 |
| `core/stage/stageObject/tools/entityDetailsManager.tsx` | feat: v4.2.6-dev 渲染、控制器与界面改进及文档更新 |
| `css/index.css` | fix(theme): mask old view-transition snapshot and sync canvas redraw |
| `locales/zh_CN.yml` | fix: 显示窗口穿透的实际退出快捷键 |
| `main.tsx` | fix: 修复启动白屏问题 |
| `sub/FindWindow.tsx` | feat: 增加正则搜索功能 |
| `sub/NodeDetailsWindow.tsx` | fix: 补充节点详细信息窗口标题 |
| `sub/RecentFilesWindow.tsx` | fix: 统一修复停靠子窗口背景透明问题 |
| `sub/TagWindow.tsx` | fix: 统一修复停靠子窗口背景透明问题 |
| `sub/WelcomeWindow.tsx` | feat: v4.2.6-dev 渲染、控制器与界面改进及文档更新 |

**合并时必须逐条核对的 11 个「保留项」**（与 §3.1 对应）：

1. `App.tsx`：无环主题 watch、`StartupPanel`/`OpenFileDialog`/`StageStatusBar`、删窗口按钮。
2. `main.tsx`：web 启动序列、健康心跳、`?minimal`/`?app`、server 最近文件恢复、手柄。
3. `Settings.tsx`：两个默认值、裁剪后的 `globalMenuConfig`、`openWorkspaceFiles`、旧配置重置。
4. `ControllerNodeEdit.tsx`：动作条单击整套判定（mousedown/mouseup/去重/Ctrl·空格排除）。
5. `TextNode.tsx`：`getActionStripHeight()` 计入尺寸与碰撞盒。
6. `TextNodeRenderer.tsx`：`renderNodeAction` 与 hover 高亮。
7. `Project.tsx`：`SessionLease` 写盘守卫、`leftButtonModeSwitch`、无 `aiEngine`。
8. `NodeDetailsWindow.tsx`：textarea + Markdown 通路与新签名。
9. `entityDetailsManager.tsx`：无 plate 的公开 API 形状。
10. `shortcutKeysRegister.tsx`：`openWorkspaceFiles` / `openKeyBindsSettings` / Ctrl+O / workspace 目录。
11. `ProjectOwnership.ts`：保留 `ProjectOwnershipLifecycle` 的最小 API 形状。

## 5. D. 上游改了、nx-pg 没动（可直接回灌）

BASE→UP 改了、但 NX 侧未改：**直接拷贝单个文件即可**。优先评估这些高价值项：

| 优先级 | 文件 | 上游改动 |
| --- | --- | --- |
| 高 | `core/service/controlService/controller/concrete/ControllerCamera.tsx` | 拖动/捏合缩放重构（322 行），修画布缩放手感 |
| 高 | `core/stage/Canvas.tsx` | 键盘事件路由 / 缩放相关修复 |
| 高 | `components/docked-area.tsx` | 停靠面板透明背景、分割线、保留选中文件、ProjectStatus |
| 高 | `core/service/dataManageService/contentSearchEngine/contentSearchEngine.tsx` | 正则搜索、负坐标边界、结果选择保留 |
| 高 | `core/render/canvas2d/utilsRenderer/WorldRenderUtils.tsx` | 渲染改进（131 行） |
| 高 | `core/render/canvas2d/basicRenderer/curveRenderer.tsx` | **用多道 glow 描边替代 canvas2d `shadowBlur`**（WebKit 伪影/性能） |
| 高 | `core/stage/Camera.tsx` | 相机行为修复 |
| 中 | `core/render/canvas2d/entityRenderer/CollisionBoxRenderer.tsx` | 碰撞框渲染 |
| 中 | `core/render/canvas2d/basicRenderer/textRenderer.tsx` | 文字渲染 |
| 中 | `core/stage/stageObject/entity/Section.tsx` | 分组渲染/行为 |
| 中 | `core/stage/stageObject/entity/LatexNode.tsx` | KaTeX 测宽、编号留白 |
| 中 | `core/stage/stageObject/association/Edge.tsx`、`EdgeCollisionBoxGetter.tsx` | 连线/碰撞 |
| 中 | `core/render/canvas2d/entityRenderer/edge/**` | 箭头形状、缩放、曲线 |
| 中 | `utils/font.tsx`、`utils/themeTransition.ts`（上游新文件） | 字体测量 / 主题切换动画 |
| 中 | `DropWindowCover.tsx` | 拖拽文字进入 |
| 低 | `locales/{en,zh_TW,zh_TWC,id}.yml`、`themes/**`、`components/ui/*` | 文案/主题/基础控件 |

完整 76 个文件清单：

| 文件 | 上游最后一次改动 |
| --- | --- |
| `DropWindowCover.tsx` | feat:可以直接拖拽文字进入,拖拽提示的文本还原 |
| `components/docked-area.tsx` | fix: 鼠标在窗口顶部的时候，显示成小手拖动抓住的形状 |
| `components/global-menu-content.tsx` | feat: refine macOS window controls and release v4.2.6-alpha1 |
| `components/theme-mode-switch.tsx` | feat: v4.2.6-dev 渲染、控制器与界面改进及文档更新 |
| `components/ui/button.tsx` | fix: 修复桌面文字布局和菜单动画 (#783) |
| `components/ui/input.tsx` | feat: v4.2.6-dev 渲染、控制器与界面改进及文档更新 |
| `components/ui/sidebar.tsx` | feat: v4.2.6-dev 渲染、控制器与界面改进及文档更新 |
| `core/Tab.tsx` | fix: preserve selected file when opening docked panels |
| `core/TabWorkspace.tsx` | fix: 调整顶部标签栏间距并让空白区域透传舞台交互 |
| `core/render/canvas2d/basicRenderer/ImageRenderer.tsx` | feat: v4.2.6-dev 渲染、控制器与界面改进及文档更新 |
| `core/render/canvas2d/basicRenderer/curveRenderer.tsx` | fix(render): replace canvas2d shadowBlur with multi-pass glow strokes to prevent WebKit2GTK bounding-box artifacts |
| `core/render/canvas2d/basicRenderer/shapeRenderer.tsx` | feat: v4.2.6-dev 渲染、控制器与界面改进及文档更新 |
| `core/render/canvas2d/basicRenderer/textRenderer.tsx` | feat: v4.2.6-dev 渲染、控制器与界面改进及文档更新 |
| `core/render/canvas2d/entityRenderer/CollisionBoxRenderer.tsx` | feat: v4.2.6-dev 渲染、控制器与界面改进及文档更新 |
| `core/render/canvas2d/entityRenderer/ReferenceBlockRenderer.tsx` | feat: v4.2.6-dev 渲染、控制器与界面改进及文档更新 |
| `core/render/canvas2d/entityRenderer/edge/EdgeRenderer.tsx` | fix: 修复箭头样子过于尖锐的问题 |
| `core/render/canvas2d/entityRenderer/edge/concrete/StraightEdgeRenderer.tsx` | fix: 修复画布缩放、节点编辑圆角与连线显示 (#786) |
| `core/render/canvas2d/entityRenderer/edge/concrete/SymmetryCurveEdgeRenderer.tsx` | feat: v4.2.6-dev 渲染、控制器与界面改进及文档更新 |
| `core/render/canvas2d/entityRenderer/edge/concrete/VerticalPolyEdgeRenderer.tsx` | feat: v4.2.6-dev 渲染、控制器与界面改进及文档更新 |
| `core/render/canvas2d/entityRenderer/edge/renderArcEdge.tsx` | fix: 修复画布缩放、节点编辑圆角与连线显示 (#786) |
| `core/render/canvas2d/entityRenderer/edge/renderCrEdge.tsx` | feat: v4.2.6-dev 渲染、控制器与界面改进及文档更新 |
| `core/render/canvas2d/entityRenderer/latexNode/LatexNodeRenderer.tsx` | feat: v4.2.6-dev 渲染、控制器与界面改进及文档更新 |
| `core/render/canvas2d/entityRenderer/multiTargetUndirectedEdge/MultiTargetUndirectedEdgeRenderer.tsx` | fix: 修复画布缩放、节点编辑圆角与连线显示 (#786) |
| `core/render/canvas2d/entityRenderer/section/SectionRenderer.tsx` | feat: v4.2.6-dev 渲染、控制器与界面改进及文档更新 |
| `core/render/canvas2d/entityRenderer/urlNode/urlNodeRenderer.tsx` | feat: v4.2.6-dev 渲染、控制器与界面改进及文档更新 |
| `core/render/canvas2d/utilsRenderer/WorldRenderUtils.tsx` | fix(render): replace canvas2d shadowBlur with multi-pass glow strokes to prevent WebKit2GTK bounding-box artifacts |
| `core/render/canvas2d/utilsRenderer/backgroundRenderer.tsx` | feat: v4.2.6-dev 渲染、控制器与界面改进及文档更新 |
| `core/render/canvas2d/utilsRenderer/searchContentHighlightRenderer.tsx` | perf: 跳过视野外的搜索高亮绘制 |
| `core/render/domElement/inputElement.tsx` | feat: v4.2.6-dev 渲染、控制器与界面改进及文档更新 |
| `core/render/svg/SvgUtils.tsx` | feat: v4.2.6-dev 渲染、控制器与界面改进及文档更新 |
| `core/service/FeatureFlags.tsx` | feat: v4.2.6-dev 渲染、控制器与界面改进及文档更新 |
| `core/service/ProjectToolSettingsSchema.ts` | fix: 修复跨平台文件锁测试、CLI 工程操作及节点碰撞递归 |
| `core/service/Themes.tsx` | feat: v4.2.6-dev 渲染、控制器与界面改进及文档更新 |
| `core/service/controlService/controller/concrete/ControllerCamera.tsx` | fix: 修复画布缩放、节点编辑圆角与连线显示 (#786) |
| `core/service/controlService/controller/concrete/ControllerCamera/mac.tsx` | feat: v4.2.6-dev 渲染、控制器与界面改进及文档更新 |
| `core/service/controlService/controller/concrete/ControllerCutting.tsx` | feat: v4.2.6-dev 渲染、控制器与界面改进及文档更新 |
| `core/service/controlService/controller/concrete/ControllerEntityResize.tsx` | feat:支持音频视频文件拖入 |
| `core/service/controlService/controller/concrete/ControllerPenStrokeDrawing.tsx` | feat: v4.2.6-dev 渲染、控制器与界面改进及文档更新 |
| `core/service/controlService/controller/concrete/utilsControlTools.tsx` | feat: v4.2.6-dev 渲染、控制器与界面改进及文档更新 |
| `core/service/controlService/shortcutKeysEngine/GlobalShortcutManager.tsx` | fix: 退出窗口穿透时恢复原置顶状态 (#824) |
| `core/service/controlService/stageMouseInteractionCore/stageMouseInteractionCore.tsx` | feat: v4.2.6-dev 渲染、控制器与界面改进及文档更新 |
| `core/service/dataGenerateService/stageExportEngine/MermaidExporter.tsx` | feat: optionally include node details in Mermaid exports (#779) |
| `core/service/dataGenerateService/stageExportEngine/stageExportEngine.tsx` | feat: optionally include node details in Mermaid exports (#779) |
| `core/service/dataManageService/contentSearchEngine/contentSearchEngine.tsx` | fix: 保留浏览搜索结果时的节点选择 |
| `core/service/dataManageService/copyEngine/copyEngineUtils.tsx` | feat:支持音频视频文件拖入 |
| `core/service/dataManageService/textNodeSmartTools.tsx` | feat: v4.2.6-dev 渲染、控制器与界面改进及文档更新 |
| `core/service/feedbackService/effectEngine/concrete/EntityCreateFlashEffect.tsx` | fix: soften node creation animation |
| `core/service/feedbackService/effectEngine/concrete/LineEffect.tsx` | feat: v4.2.6-dev 渲染、控制器与界面改进及文档更新 |
| `core/service/feedbackService/effectEngine/concrete/RectangleFadeEffect.tsx` | feat: v4.2.6-dev 渲染、控制器与界面改进及文档更新 |
| `core/service/feedbackService/effectEngine/concrete/RectangleRenderEffect.tsx` | feat: v4.2.6-dev 渲染、控制器与界面改进及文档更新 |
| `core/service/feedbackService/effectEngine/concrete/RectangleSplitTwoPartEffect.tsx` | feat: v4.2.6-dev 渲染、控制器与界面改进及文档更新 |
| `core/service/feedbackService/effectEngine/effectMachine.tsx` | feat: v4.2.6-dev 渲染、控制器与界面改进及文档更新 |
| `core/service/feedbackService/stageStyle/StageStyleManager.tsx` | fix(theme): mask old view-transition snapshot and sync canvas redraw on theme switch |
| `core/service/feedbackService/stageStyle/stageStyle.tsx` | feat: v4.2.6-dev 渲染、控制器与界面改进及文档更新 |
| `core/stage/Camera.tsx` | fix: 修复画布缩放、节点编辑圆角与连线显示 (#786) |
| `core/stage/Canvas.tsx` | fix: 尝试修复Intel用户反馈的30分钟后canvas反复透明闪烁的问题 |
| `core/stage/stageManager/StageManager.tsx` | perf: updateReferences 用 uuid 索引替代实体×关系双层全量遍历 (#780) |
| `core/stage/stageManager/concreteMethods/StageDeleteManager.tsx` | feat:支持音频视频文件拖入 |
| `core/stage/stageObject/abstract/ConnectableEntity.tsx` | fix: 修复画布缩放、节点编辑圆角与连线显示 (#786) |
| `core/stage/stageObject/abstract/StageEntity.tsx` | fix: 修复跨平台文件锁测试、CLI 工程操作及节点碰撞递归 |
| `core/stage/stageObject/association/Edge.tsx` | fix: 修复画布缩放、节点编辑圆角与连线显示 (#786) |
| `core/stage/stageObject/association/EdgeCollisionBoxGetter.tsx` | feat: v4.2.6-dev 渲染、控制器与界面改进及文档更新 |
| `core/stage/stageObject/entity/LatexNode.tsx` | feat: v4.2.6-dev 渲染、控制器与界面改进及文档更新 |
| `core/stage/stageObject/entity/Section.tsx` | feat: v4.2.6-dev 渲染、控制器与界面改进及文档更新 |
| `locales/en.yml` | fix: 显示窗口穿透的实际退出快捷键 |
| `locales/id.yml` | feat: 增加正则搜索功能 |
| `locales/zh_TW.yml` | fix: 显示窗口穿透的实际退出快捷键 |
| `locales/zh_TWC.yml` | feat: 增加正则搜索功能 |
| `state.tsx` | fix: 显示窗口穿透的实际退出快捷键 |
| `themes/catppuccin-frappe.yml` | feat: v4.2.6-dev 渲染、控制器与界面改进及文档更新 |
| `themes/catppuccin-latte.yml` | feat: v4.2.6-dev 渲染、控制器与界面改进及文档更新 |
| `themes/catppuccin-macchiato.yml` | feat: v4.2.6-dev 渲染、控制器与界面改进及文档更新 |
| `themes/catppuccin-mocha.yml` | feat: v4.2.6-dev 渲染、控制器与界面改进及文档更新 |
| `utils/emacs.tsx` | fix: 应用主题时设置联动无限递归导致主题错乱；Shift 符号快捷键无法触发 |
| `utils/font.tsx` | fix: 修复桌面文字布局和菜单动画 (#783) |
| `vite-env.d.ts` | feat: v4.2.6-dev 渲染、控制器与界面改进及文档更新 |

## 6. E. 不做 / 已删（只列一句）

AI 全链路、扩展系统/市场、协作与账号、OCR、系统级全局快捷键、自动更新、deep-link、macOS 原生菜单、
platejs 富文本编辑器及其 UI、媒体节点/播放、sdf/msdf 字体图集、桌面 CLI 运行时、`examples/`、
原版 71 个前端测试——**按 Agent.md 的范围明确不做，不需要在迁移时恢复**。细节与替代关系见
`.claude/skills/diff-log/references/` 与 `PROGRESS.md` 各轮记录；`pending.md` 里是已知的 UX 语义差。

## 7. F. 上游更新迁移 SOP

1. **同步上游**：`git -C <upstream> fetch`，确定新的 `UP` commit。
2. **重算集合**（每次都重新算，不要凭记忆）：
   ```bash
   git -C "$UPSTREAM" diff --name-only $BASE..$UP -- app/src        > /tmp/up-changed.txt
   git -C "$UPSTREAM" diff --name-only $BASE       -- app/src        # sanity：BASE 自身
   ```
3. **每个 file 落四桶**：
   - NX 不存在 + 不做 → 跳过；
   - NX 不存在 + 要做 → 新建（注意 `@/` 路径、Tauri import 必须走 shim）；
   - NX 有 + NX 未改 → 直接拷（先 `diff -u --strip-trailing-cr` 确认，只拷内容不拷行尾）；
   - NX 有 + NX 已改 → **三方合并**：`git diff BASE UP -- <file>` 生成补丁，手工 apply，
     并对照 §3 的「保留项」逐条确认。
4. **禁止整目录覆盖**：`src/web/frontend/app/src`、`app/shims`、`vite.config.js`、`tsconfig.json`。
5. **改完必须验证**：
   ```bash
   pnpm test                 # lint + build + smoke + unit
   pnpm run dev              # 或 pnpm start
   # 浏览器打开 ?selftest=1 跑交互自测；重点回归：
   #   主题明暗切换 / 图片粘贴 / 动作条单击打开与执行 / 双击正文编辑 /
   #   框选 / 拉线 / 斩断 / 窗口边缘拖出 / 启动页与恢复 / 快捷键设置 / 工作区文件浏览
   ```
6. **回写文档**：更新本文档的 BASE/UP、§1 统计、§3/§4 表格；新增特化登记到
   `.claude/skills/diff-log/references/`；`PROGRESS.md` 记一轮。

> 行尾：`git diff` 默认会把 CRLF/LF 差异当成整文件改动。统计/合并前统一
> `--strip-trailing-cr`（或 `git diff -w`），否则 `App.tsx` / `GlobalMenu.tsx` 会虚报上千行。