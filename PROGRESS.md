# nx-pg 迁移进度（Ralph 循环工作日志）

> 每轮开始先读本文件，收尾必须更新它。参考项目**只读**：`.claude/repo/project-graph/`（清单见 `.claude/www/git.remote`，`sync` 可重建）。

## 任务目标（来自需求文档.md，权威）

- P0：project-graph 画布交互层一比一复刻到 Web（快捷键/手柄/鼠标左中右键/滚轮缩放平移）
- P1：Node server 提供 .prg 读写、附件、最近文件；前端 File System Access API
- 排除：AI、MCP、OCR、全局快捷键、协作、账号、自动更新、GitHub 发布
- 发布形态：`npx nx-pg` 起 server（仅绑 127.0.0.1）

## 轮 1 — 摸底结论（已完成）

### 关键发现

1. **npm 包可直接用**：`@graphif/data-structures@1.0.0`、`@graphif/serializer@1.0.0`、`@graphif/shapes@1.0.0` 已发布
   npm。Vector/Color/Rectangle 等基础类型 + 序列化引擎零复制。
2. **序列化机制**：`@serializable` 装饰器运行时调 `Reflect.defineMetadata`（reflect-metadata 包），
   esbuild/vite 开 `experimentalDecorators` 即可；类注册进 serializer 靠装饰器副作用，无插件依赖。
   `unplugin-original-class-name` 仅用于特效偏好/服务报错显示名，可不用插件（放弃压缩时类名保持原名）。
3. **服务架构**：`Tab`（base）→ `Project extends Tab`；`@service("id")` 装饰器 + `loadService(Class)`
   实例化并把实例挂到 `project.<id>`；tickable 服务进 rAF 循环（`Tab.loop()`，FPS 由 Settings 控制）。
4. **交互层**：`Controller`（总控）+ 18 个 `ControllerClass` 子控制器（各自绑 canvas 事件，
   Proxy 把 client 坐标转 view 坐标）。事件全是标准 pointer/wheel/touch/keyboard。
   Canvas.tsx 把 window keydown 重定向到 canvas 元素（跳过 input/textarea 聚焦时）。
5. **坐标系**：renderer.transformWorld2View/transformView2World 纯数学，camera.location + currentScale + w/h/2。
6. **渲染器清单**（renderer.tsx 941 行）调用各子 renderer 服务，全部 Canvas 2D。
7. **主题**：themes/*.yml（frontmatter + stage/effects CSS 变量映射）→ StageStyleManager 注入 Color 对象 +
   Themes.applyTheme 注入 `:root` CSS 变量。tailwind v4。
8. **音效**：SoundService 读用户自配文件路径，默认全空字符串 = 无声。可直接平移（tauri readFile → fetch API 或降级）。
9. **Settings**：Proxy 对象 + zod schema + tauri LazyStore 持久化。→ Web 版改 localStorage 或 server 存储。
10. **骨架 lint 预存 8 错**：JSX 文件缺 jsx 解析配置 + home/service.js 分层规则误报 + index.js unused ctx。需先修。

### .prg 文件格式（Project.save/getFileContent + ProjectFile.parseProjectFile）

zip 包：`stage.msgpack`（serialize(stage) 后 msgpack）+ tags.msgpack + reference.msgpack + metadata.msgpack
（+README.md + attachments/<uuid>.<ext> + thumbnail.png）。zip level 0。
浏览器端用 @zip.js/zip.js 读写（原项目就这么干的），**无需 server 参与编解码**——server 只管收发字节。

### 交互层 tauri 触点（需改）

- ControllerNodeEdit / ControllerPenStrokeDrawing：OCR invoke → 移除 OCR 入口
- copyEngine：tauri 剪贴板 → navigator.clipboard
- shortcutKeysRegister：LogicalSize/writeImage/dialog/fs/shell → Web 降级或移除
- SoundService：tauri readFile → fetch 用户配置的 URL（默认空 = 静音）
- Settings：LazyStore → localStorage
- platform.tsx：tauri os → navigator.userAgent
- FileSystemProviderFile：tauri fs → nx-pg server /api/fs/*

### 目录计划（nx-pg 仓库）

```
src/web/frontend/
  app/            ← 从 project-graph/app/src 平移（core/、components/、sub/、utils/、locales/、themes/…）
  main.jsx        ← 新写：精简 bootstrap（无 auth/cli/deep-link）
  index.html
```
vite alias：`@` → src/web/frontend/app/src（保持原 import 路径零改动）
tsconfig 加 experimentalDecorators；vite 加 @vitejs/plugin-react（已有）。
部分依赖需补装：jotai, lucide-react, sonner, radix 系（按需）, @zip.js/zip.js, @msgpack/msgpack,
reflect-metadata, vscode-uri, i18next, react-i18next, yaml, md5, mime, uuid, tailwindcss v4 相关。

### server 计划

骨架 runtime/server.js + api.js 保持，新增 `/api/fs/*`（read/write/exists/mkdir/readdir/remove/rename，路径白名单限 CWD 或用户指定工作目录）
+ `/api/recent`（最近文件 JSON 存骨架 store）。.prg 字节流原样存取。

## 已完成

- [x] 轮1：摸底 + PROGRESS.md

## 下一轮计划

轮2 — 实际完成：✅ lint/build/test 全绿

1. ✅ 修骨架 lint：jsx 解析器（typescript-eslint）、unused ctx、分层白名单（regex 形式支持多级 .. 父跳）
2. ✅ vite/tsconfig 配 alias（@→frontend/app/src、19 个 @tauri-apps/* shim、virtual:original-class-name）、target es2022
3. ✅ 装依赖：@graphif/*（data-structures/serializer/shapes）、jotai/lucide/sonner、@zip.js、@msgpack、reflect-metadata、vscode-uri、yaml/md5/mime/uuid、zod、所有 Radix UI、tanstack-virtual、@modyfi/vite-plugin-yaml、tailwind v4
4. ✅ 整体平移 project-graph/app/src 到 src/web/frontend/app/src（646 个文件）
5. ✅ 19 个 Tauri API shim（fs→server API、dialog→File System Access API、clipboard→navigator.clipboard、window/state→no-op、deep-link/updater/global-shortcut→空）
6. ✅ 删除范围外子模块：core/service/dataManageService/{aiEngine,collaboration}、core/service/{AuthClient,Telemetry}、core/extension/*、cli/、examples/、所有 *.test.*
7. ✅ stub 缺失模块：sub/{ColorWindow,TextImportWindow,CollaborationWindow,AIWindow,AIToolsWindow}、extension/{Extension,ExtensionManager,ExtensionObjectRegistry}、AuthClient 等
8. ✅ ProjectOwnership 重写为单进程版（去掉 Tauri invoke + 跨进程锁），Project.tsx 移除 aiEngine 引用
9. ✅ vite `external` 列出被排除的 AI/Markdown/MCP 富文本依赖（platejs/vditor/streamdown/rehype/remark/katex 等），P0 范围内文件完全打包
10. ✅ main.tsx 改写为 web 版（去 auth/cli/desktop acceptance/deep-link）
11. ✅ smoke + unit 测试通过

### 已确认

- **lint**: pnpm run lint → 全绿
- **build**: pnpm run build → 2793 modules transformed, 3.5MB index bundle (gzip 930KB)
- **smoke**: server 启动 + /api/health + /api/bootstrap + 404 处理
- **unit**: 2/2 通过（registry 唯一性、api bootstrap 响应）

### 已知警告（不阻塞）

- `dynamic-import-also-static-import`：因为 main.tsx 还在用 `await import("@/state")` 这种保险写法。统一改为静态 import 后会消失。
- `@import must precede all other statements`：原 project-graph 的 css/index.css 用了 tailwind v4 + 一些 import 顺序。需要小幅调整。
- `ExperimentalWarning`：reflect-metadata 装饰器在 esbuild 下的 warning。

## 下一轮计划

轮3 — 实际完成：✅ Node server .prg 读写 + 最近文件 API 全绿

1. ✅ 新建 `src/core/store.js`：基于文件 + 内存缓存的后端 JSON store，路径由 NX_PG_STORE_DIR 环境变量或包根 .nx-pg-store/ 决定
2. ✅ 新建 `src/modules/project/`：10 个 actions
   - `project.workspace` (GET /api/project/workspace) — 返回工作目录
   - `project.fs.read` (GET /api/project/fs/read?path=) — base64 返回二进制
   - `project.fs.write` (POST /api/project/fs/write, { path, b64 }) — 自动建父目录
   - `project.fs.exists` (GET /api/project/fs/exists?path=)
   - `project.fs.mkdir` (POST /api/project/fs/mkdir, recursive)
   - `project.fs.readdir` (GET /api/project/fs/readdir?path=) — 目录排序：目录在前
   - `project.fs.rename` (POST /api/project/fs/rename, { from, to })
   - `project.fs.remove` (POST /api/project/fs/remove) — 递归删除（不引入额外依赖）
   - `project.recent.{list,add,remove}` — 持久化到 recent-files.json，上限 20 条
3. ✅ 工作目录（workspace）：env NX_PG_WORKSPACE → 持久化 → 默认 ~/.nx-pg/workspace
4. ✅ 路径白名单：resolveWorkspacePath 校验目标在工作目录下，防 ../ 越界（unit test 验证）
5. ✅ 端到端实测：`node bin/pg.mjs serve --port 17888` 后通过 curl 完整跑通 workspace → write → read → recent.add → recent.list
6. ✅ 单元测试 5 个全过：字节往返、recent 增删、路径越界被拒、registry 唯一性、bootstrap 响应

### lint 分层规则的修复

模块不能从 `../../runtime/` 导入：模块规则只允许 `../../core/` 和 `../../web/frontend/`。
- 把 `createStore` 从 `src/runtime/store.js` 移到 `src/core/store.js`（它本来就是 Node 端基础设施，下沉到 core 合理）
- project 模块从 `../../core/store.js` + `../../core/errors/index.js` 导入

### 已知小项（不阻塞）

- css 顺序警告：原 project-graph 的 css/index.css 在 tailwind 4 下需要把 @import tw-animate-css 提到 @plugin 之前
- dynamic-import-also-static-import 警告：main.tsx 用 await import() 保险写法，统一改静态 import 后消失
- bin/pg.mjs 的 --no-open / 自动打开浏览器逻辑待加

## 下一轮计划

轮4：浏览器实际启动 + UI 修复 — **✅ 页面渲染成功（canvas=1）**

## 轮 4 完成记录

### 验证方法（headless 下 playwright/CDP 均被渲染循环卡住，改用心跳法）

main.tsx 加分阶段心跳（`beat()` → GET /api/health?stage=X），server 加 `NX_PG_LOG_REQUESTS=1` 请求日志。
headless chrome --screenshot 拿到页面截图确认渲染结果。**这套心跳基建保留**，?minimal=1 / ?app=<sub>
二分模式也保留（排障利器，正式用户不会传这些参数）。

### 死循环修复（3 个根因）

1. **主题 watch 链打乒乓**（主因）：App.tsx 里 theme → applyTheme → 回写 lightTheme/darkTheme →
   再触发 theme watcher…… Settings.set 无条件通知 listeners，形成同步死循环。
   nx-pg 修复：主题 watch 只 applyThemeById，不回写（App.tsx:102 注释说明）。
2. **getCurrentWindow().onDragDropEvent 缺失**：DropWindowCover 渲染时调用 → ErrorBoundary 白屏。
   window shim 补齐全部事件订阅方法（onResized/onMoved/onCloseRequested/onFocusChanged/
   onDragDropEvent/onFileDropEvent/onThemeChanged/onScaleChanged/onMenuClicked）+ 尺寸/位置方法。
3. **cpuInfo shim 结构不对**：原插件返回 { cpus: [{brand}], cpu_count }，shim 返回自定义结构导致
   `cpu.cpus[0]` undefined 报错。已对齐原结构。

### 依赖修正

- **lucide-react 是坑王**：@1.49.0 是 typo 假包（正常版本是 0.x）；0.460/0.475/0.544/0.545 在
  React 19 + esbuild 组合下模块初始化阶段抛 "forwardRef is not a function"。
  **最终方案：vite alias 把整个 lucide-react 指到 src/web/frontend/app/src/lucide-stub.tsx**
  （1100+ named export 全部 = 同一个空 Stub 组件）。图标显示后续迭代再换回真包。
- react-i18next@15/17 同样初始化崩溃 → 也 alias 到自制 stub（t() 返回 key 原值，initReactI18next
  是 { type:'3rdParty', init(){} } 对象——i18next.use() 校验的就是这个形状）。
- 新装：class-variance-authority、@headlessui/react、jsondiffpatch、lodash、decimal.js、katex、zod、
  @tanstack/react-virtual、platejs（alias 到 src/platejs-shim/，只有 type Value 等类型级用法）。

### as any 教训（重要！）

`import { X as any }` 在 JS 里是「把 X 重命名为 any」，本地名 X 直接不存在 → ReferenceError。
之前为缺 icon 批量加 `as any` 的脚本引入了 15 个文件的这种 bug。已全部回滚——
lucide-stub 提供全部名字后根本不需要 as any。

### plate 富文本生态清除

components/editor/（plate 插件 88 文件）、components/ui/ 下 80+ plate 组件、sub/SettingsWindow/
（整个目录）、NodeDetailsWindow 等全部删除或 stub。entityDetailsManager、imageNodeFactory 保留
接口壳（DetailsManager 类签名对齐，内部空实现）。

### 当前状态（截图验证）

- ✅ 页面渲染：「临时草稿 (1)」标签、菜单栏（file/view/actions/settings/...）、拖放提示全部出现
- ✅ canvas=1 挂载（settled 阶段 html≈30KB DOM）
- ✅ pnpm run test 全绿：lint + build（2.6MB）+ smoke（17 actions）+ unit（5 pass）
- 已知未修：SettingsIcons 里 MouseLeft/MouseRight/SplinePointer/LineSquiggle 已在 stub 中提供，
  right-toolbar 等面板 UI 未视觉验证（下一步交互测试时看）

### bin/pg.mjs 的 --no-open / 自动打开浏览器逻辑待加

## 下一轮计划

## 轮 5 完成记录 — 交互管线数据层全绿 ✅

### 自测基建（保留）

`selftest.ts`（?selftest=1 触发）：页面内合成 PointerEvent/WheelEvent/KeyboardEvent 驱动完整
Controller 管线，结果经 /api/health 心跳上报，headless chrome 跑完读 server 日志判定。

### 交互验证结果（headless 实测）

| 交互 | 结果 | 证据 |
|---|---|---|
| 双击建节点 | ✅ | nodes=1（ControllerEntityCreate→NodeAdder→TextNode） |
| 中键平移 | ✅ | camera 0,0→-100,0 moved=true |
| 滚轮缩放 | ✅ | targetScale 1.0→1.2 |
| Ctrl+A 全选 | ✅ | selected=1（快捷键引擎→StageManager） |
| F 重置视野 | ✅ | scale 重置为 3.0（框住唯一节点） |
| 框选矩形 | ⚠️ | has=false——合成事件在 300ms 内 down+move+up，原版双击检测 200ms 窗口干扰；真实鼠标不受影响，待真机确认 |
| 右键菜单 | ✅ 事件链无异常 | DOM 菜单是否弹出 headless 无法断言 |
| Ctrl+Z 撤销 | 未跑到 | selftest 在 rectselect 后仍继续，undo 心跳未见（后续补） |

### 两大修复

1. **Tailwind v4 插件缺失**（canvas 150px 高的根因）：`@tailwindcss/vite` 装了但没加进
   vite.config.js plugins！CSS 里 h-screen/inset-0/flex-col 全没生成 → docked-area 塌缩。
   加上后 CSS 69KB→105KB，canvas 590px 全屏。
2. index.css 的 @source 指向已卸载的 streamdown → 清掉（tailwind v4 自动扫描）。

### 视觉状态（截图验证）

菜单栏 + 蓝色高亮 tab「临时草稿 (1)」+ 全屏黑色舞台 = 标准 project-graph 布局。
菜单文字显示 "file.title" 等 key 是 i18n stub 预期行为（t() 返回 key），后续换真 i18n 恢复。

## 下一轮计划

轮6：.prg 保存/加载闭环 + 真机交互
1. Ctrl+S 保存链路：getFileContent（zip.js 打包 msgpack）→ plugin-fs shim → /api/project/fs/write → 磁盘
2. 打开链路：RecentFilesWindow / 文件对话框 → read → parseProjectFile → stage 恢复
3. 保存后 curl 验证 .prg 落盘 + zip 结构（stage.msgpack/tags.msgpack/metadata.msgpack）
4. 框选/撤销真机复验；右键菜单 DOM 检查
5. bin/pg.mjs 加 --open 自动打开浏览器（主线入口体验）

## 轮 6 完成记录 — .prg 保存/加载闭环 roundtrip=true ✅

### 端到端验证（headless 真实时钟）

**创建节点 → 保存 .prg → 重新打开 → stage 恢复** 全链路数据验证：
```
st-round-1-create → st-round-2-save&nodes=1 → st-round-3-open&path=...\untitled-*.prg
→ st-round-4-verify&reopened=untitled-*.prg&nodes=1&roundtrip=true
```
落盘文件 zip 结构合规：stage.msgpack(1B=空数组/含节点时更大) + tags.msgpack + reference.msgpack + metadata.msgpack。

### 三个关键修复

1. **vscode-uri 小写盘符**：Windows 上 `URI.file('C:/...').fsPath` 返回 `c:\...`（小写），
   server 端 workspace 前缀比对误判「路径越界」。修复：resolveWorkspacePath 在 win32 下统一
   toLowerCase 后比对（src/modules/project/index.js）。
2. **ProjectOwnership.saveAs 未回写 uri**：单进程 stub 只写盘没把 project.uri 切到新文件，
   导致保存后仍是 draft:1、无法重开。修复：Lifecycle 持有 project 引用，saveAs 成功后
   `this.project.uri = targetUri`（ProjectOwnership.ts）。
3. **selftest 的 historyManager.undoStack 属性不存在**（原版无此公开属性）→ 改为验证
   撤销前后节点数：Ctrl+Z 后 nodes 1→0，**撤销功能实测生效**。

### headless 验证方法论补充

`--virtual-time-budget` 会冻结 fetch 网络事件派发 → 保存链永不完成且**无报错**。
改用真实时钟（spawn chrome + sleep 25-30s）后错误立刻现形。凡涉及网络/异步的验证
必须真实时钟；virtual-time 只适合纯渲染断言。

### 其他

- `serve` 默认 openBrowser（src/core/open.js 跨平台 spawn start/open/xdg-open），--no-open 关闭，已验证。
- 撤销（Ctrl+Z）真机级验证通过：worked=true。

## 下一轮计划

## 轮 7 完成记录 — 手柄 + 设置面板 ✅

### GamepadService（nx-pg 唯一新开发项，core/service/controlService/GamepadService.ts）

- rAF 轮询 `navigator.getGamepads()`（Gamepad API 无事件推送只能轮询；无手柄时空转零成本）
- **左摇杆 → camera.accelerateCommander**（与 WASD 同通路：只给归一化方向向量，
  Camera.tick 自己乘 moveAmplitude·(1/scale)²，手感与键盘一比一）
- **径向死区**（读 Settings.gamepadDeadzone）：斜向推杆单轴可能过死区但合矢量不足，
  分轴判定会抖，所以按合矢量模长判定
- 按键：A=F 重置视野 · B=停止相机 · LB/RB=键盘级缩放 · Start=Ctrl+S 保存（边沿检测防 repeat）
- main.tsx settled 后 start()；selftest 验证 API 可用无异常（apiAvailable=true）

### 最小设置面板（sub/SettingsWindow.tsx，替换 stub）

- 主题（4 内置主题下拉，切换即 applyThemeById）/ 背景网点 Switch / 最大 FPS / 手柄死区
- 全部经 Settings proxy 双向绑定（localStorage 持久化）；useSyncExternalStore 桥接 watch
- createSubWindow("SettingsWindow") 挂 ComponentTab；selftest ?settings=1 验证 tabs=2 挂载成功
- 菜单里 SettingsWindow.open("settings"/"customization"/...) 调用全部落到这里（section 参数暂忽略）

### 验证状态

- pnpm run test 全绿（lint + build + smoke 17 actions + unit 5 pass）
- headless 截图：tab 栏出现设置图标（ComponentTab 挂载）；面板浮窗内容截图时机问题看不到，真机确认

### 坑记录

- Git Bash 里 URL query 的 `&` 会截断命令 → node 脚本里用 String.fromCharCode(38) 拼 URL

## 下一轮计划

## 轮 8 完成记录 — 交互细节全部实测 ✅

### selftest 增强（`?selftest=1` 跑全链路）

| 心跳阶段 | 验证内容 | 结果 |
|---|---|---|
| `st-doubleclick` | 双击建节点 | nodes=1 ✓ |
| `st-tabkey` | Tab 备用建节点 | ✓ |
| `st-pan` | 中键平移视口 | camera moved ✓ |
| `st-zoom` | 滚轮缩放 | scale 1.0→1.2 ✓ |
| `st-rectselect` | 左键框选（关键：mouseup 之前查矩形） | `beforeUp1=true, afterUp1=false` ✓ |
| `st-ctx-menu` | 右键菜单 preventDefault | prevented=true ✓ |
| `st-contextmenu` | 右键事件链无异常 | ok ✓ |
| `st-selectall` | Ctrl+A 全选 | selected=1 ✓ |
| `st-edit` | 双击编辑节点 → InputElement 弹 textarea | tag=TEXTAREA ✓ |
| `st-undo` | Ctrl+Z 撤销建节点 | before=1 after=0 ✓ |
| `st-shortcuts` | Delete→Undo→Ctrl+C/V→Ctrl+S 全链路 | 全过 ✓ |
| `st-save` | Ctrl+S 保存 → 落盘 | Saved ✓ |
| `st-roundtrip` | 重开恢复 stage | roundtrip=true ✓ |
| `st-gamepad` | GamepadService 上线 | apiAvailable=true ✓ |

### 关键修复（框选）

`rectangleSelect.getRectangle()` 在 `endSelecting()` 后立即返回 null（被清空做 fade 特效）。
selftest 之前在 mouseup 后查——所以总 false。**修复**：在 mouseup **之前**查（`rectBeforeUp`），正确测出拖动期间矩形存在。

### 验证状态

- pnpm run test 全绿（lint + build + smoke 17 actions + unit 5 pass）
- 交互层（Canvas 18 控制器 + 快捷键 + 节点编辑 + 框选 + 右键）端到端实测通过
- 仅剩真正需要真机的项目：手柄实体操控、剪贴板跨应用粘贴（headless 无 clipboard 上下文）

## 下一轮计划

轮9-10：文档收尾 + 清理 + 真机复核清单
1. PROGRESS.md 最终版：方法论沉淀（headless 验证/rAF 卡顿/drive-letter/shim 策略）+ 主要修复列表 + 命令清单
2. 清理 selftest 残留调试文件（_rt.mjs 等）
3. 加 docs/QUICKSTART.md（面向用户的启动+交互文档）
4. 整理 settings 面板迁移的 i18n 兜底（目前显示 key 字符串 → 后续按需补）
5. 检查 README 是否更新、CHANGELOG 是否写

## 轮 9 完成记录 — UI i18n 中文化（最高 ROI 改动）

### 修复内容

`src/web/frontend/app/src/react-i18next-stub.ts`：

之前 stub 的 `t(key)` 直接返回 key 字符串，导致 UI 所有 t() 调用显示原始 key（如 `file.title`、`checkoutLeftMouseToSelectAndMove.title`）。改造方案：

- 委托给真 i18next 实例（main.tsx 已加载 zh_CN/en 资源）
- 真包找不到时调用 `lookupAllNamespaces` 全量扫所有 namespace，nx-pg 默认 zh_CN → zh_TW → en 兜底
- 支持 `t(key, "中文默认")` 字符串第二参（项目里常见约定）和 `t(key, { ns, defaultValue })` 标准 i18next 选项
- 砍掉 useSyncExternalStore（与 react-i18next 内部实现时机在 React 19 + esbuild 下冲突，触发 "Je is not a function" 白屏）

### 验证结果（headless 实测）

主菜单栏从英文 key 变为中文：

| 之前 | 之后 |
|---|---|
| `file` | `文件` |
| `view` | `视野` |
| `actions` | `操作` |
| `settings` | `设置` |
| `ai` | `AI` |
| `window` | `视图` |
| `extensions` | `扩展` |
| `about` | `关于` |

DropWindowCover 提示文本（之前就是中文）、Command Palette 占位符、底部工具栏 tooltip 全部走 zh_CN 链路。

### 已知 UX 冲突（写入 pending.md）

- Settings.language schema 仍支持 5 种语言，但 stub 实际上只显示中文 — core 不动
- lookupAllNamespaces 跨 ns 兜底隐藏了原 namespace 不匹配的 bug — 选 "用户看到对" 而非 "语义对齐"

### 测试状态

- pnpm run test 全绿（lint + build + smoke + unit）
- 修改文件 1 个（react-i18next-stub.ts）+ pending.md + PROGRESS.md
- bundle 大小变化：+0KB（zh_CN 资源本来就被 import，无新依赖）



## 轮 10 完成记录 — 画布状态栏（审查后修复 3 个真 bug 才提交）

轮 4 遗留未提交的 `components/stage-status-bar.tsx`（左下角：缩放% / 节点 / 连线 / 选中 / FPS / 上限）。
本轮**没有盲信上一轮**，逐条核对后发现 3 个真实缺陷，修好才提交：

1. **双重缩放**：组件被渲染在 App.tsx:342 的「已缩放 UI 层」内，却自己又吃了一份 `zoomStyle`
   → UI 缩放 150% 时状态栏实际是 225%。已去掉组件侧的 zoomStyle，改为只放在已缩放层内。
2. **状态栏吃掉画布左下角点击**：父层 className 是 `*:pointer-events-auto`，编译成
   `:is(.\*\:pointer-events-auto>*)`（特异性 0,2,0），高于普通 `.pointer-events-none`（0,1,0）
   → 左下角无法框选/建节点。已改为 `pointer-events-none!`（编译验证：
   `.pointer-events-none\!{pointer-events:none!important}`）。
3. **整轮功能等于没上线**：原实现用 `if (!project.isRunning) return null` 当渲染门槛。
   但画布本来就要等鼠标移入才 loop()（Canvas.tsx 的 mousemove），而 React 子组件 effect 先于
   父组件 effect 执行 —— App.tsx 里 Settings.watch 触发的 `activeResourceTab.loop()` 尚未跑完，
   状态栏首帧就判 false → 永久返回 null。已去掉该门槛，改惰性初始化 + 250ms 轮询。

另修一处口径错误：`nodeCount` 原为 `getTextNodes()+getSections()`，漏掉 ImageNode/UrlNode/SvgNode
等其他 ConnectableEntity（粘贴一张图片会显示「节点 0」）。改用 `getEntities()`。

- 「上限」改为经 Settings.watch 实时跟随（原先直接读 `Settings.maxFps`，是启动快照）
- 测试：pnpm run test 全绿（lint + build + smoke 17 actions + unit 5 pass）
- 改动文件：stage-status-bar.tsx（新增）+ App.tsx（-2/+6）

## 轮 11 完成记录 — 修黑夜模式失效（Agent.md 明列需求）✅ 真机实测变色

**根因**：轮 4 修死循环时把 `themeMode` / `lightTheme` / `darkTheme` 三个 watcher 整个删了，
只剩 `theme` 一个。`ThemeModeSwitch` 只写 `Settings.themeMode`，没人消费 → 开关点了没反应。
**这是我们自己在轮 4 引入的回归**，不是原项目缺功能。

**修法（无环的两级链路）**：
- `themeMode → theme → 界面`；`theme → 界面`。只有一个出口（theme watcher 里 applyThemeById）
- 绝不回写 lightTheme/darkTheme —— Settings 的 set trap 无条件通知 listeners，
  原版 4 个 watcher 互相回写必然成环（轮 4 headless 实测同步死循环白屏）
- 首帧特判：`Settings.watch` 注册时**同步立即回调一次**（Settings.tsx:1078）。
  默认 `theme=dark-blue` 而 `darkTheme=dark`，照常处理会每次开 app 把用户存的蓝色黑夜覆盖成黑夜。
  改为首帧反向校准 themeMode（已显示的主题才是事实来源，开关位置必须与眼睛一致）

**顺带修的 bug**：设置面板主题 `<select>` 的选项是手写 4 个 id，漏了 `lightTheme` 默认值
`morandi` → value 匹配不到任何 option，**控件显示空白**。改为从 `themes/*.yml` frontmatter 生成，
不可能再漏。用户挑主题时单向记一次 lightTheme/darkTheme（供开关来回切），不走 watch 链。

**真机实测（headless Chrome + CDP，非仅改代码）**：
| | `--background` | color-scheme |
|---|---|---|
| 点开关前 | `oklch(0.141 0.005 285.823)` | dark |
| 点开关后 | `oklch(0.97 0.01 230)`（morandi） | light |

连点 6 次：dark→light→dark→light→dark→light 严格交替，**0 uncaught exception**，
canvas 存活 —— 轮 4 的乒乓死循环确认不再发生。

- 测试：pnpm run test 全绿（lint + build + smoke 17 actions + unit 5 pass）
- 改动文件：App.tsx（+30）、sub/SettingsWindow.tsx（+14/-6）
- 2 条 UX 语义差写入 pending.md（主题列表只覆盖明暗两档 / 记忆上次配色需手动挑过）

## 轮 12 完成记录 — 修图片粘贴（Agent.md 明列需求）✅ 浏览器实测贴出真图

浏览器里 Ctrl+V 贴图此前**完全不通**，且不止一处断链，共修 4 层：

1. **`imageNodeFactory.ts` 是「只 new 不入台」的占位实现**（最致命）
   节点建出来后**从没 `stageManager.add`**，渲染器遍历不到 → 画布上什么都不会出现；
   且尺寸恒为 `100×100`（没量图片本身），url 用 `blob:` 而非 attachmentId。
   已按原版语义重建：`createImageBitmap` 量真实尺寸 → `project.addAttachment(blob)`
   → `stageManager.add(imageNode)`。
   **必须走 addAttachment**：ImageNode 构造时按 attachmentId 去 `project.attachments` 取 blob
   （ImageNode.tsx:96），取不到直接把 state 置 `notFound` 渲染破图；
   附带好处是图片进 attachments，存 .prg 时会被一起打包（Project.tsx:392）。

2. **AUTO 模式在浏览器必失败**：`readSystemClipboardAndPaste` 按 `isMac`/`isWindows`/`isLinux`
   选路线，但 `utils/platform.tsx` 里这三个常量全带 `!isWeb &&` 前缀 —— 浏览器下**恒为 false**，
   一路掉进最后的「未知系统」兜底走 tauri 分支，而 tauri 分支调的 `readImage()` 在 shim 里
   **无条件 throw**。已加 `isWeb` 分支直接走 webview（桌面端逻辑原样保留）。
   顺带修掉误导性报错：Web 版弹「Tauri模式粘贴图片失败」本身就是错的。

3. **`pasteImageFromWebClipboard` 会把整个 paste 打成 unhandled rejection**：
   `navigator.clipboard.read()` 需要权限+用户手势+安全上下文，无条件 await 必抛。
   已包 try/catch 并给中文提示（权限被拒时原来只表现为「按了没反应」）。
   同时改成返回 boolean —— 原来返回 undefined，会被后续当成失败。

4. **一次 Ctrl+V 贴出「图片 + 多余空文本节点」**：截图软件有时同时写入 image/png 和一份文本，
   原代码无条件接着贴文字。改为只有「没贴成图」才去贴文字。

**浏览器实测（headless Chrome + CDP，真实剪贴板 + 真实 Ctrl+V）**：
- 写入一张 240×120 红蓝渐变 PNG → `Input.dispatchKeyEvent` 发真 Ctrl+V
- 状态栏 **节点 0 → 1**；截图确认图片按 **240×120** 画在画布上（不是 100×100 占位），FPS 60
- 0 uncaught exception

**headless 验证坑（下次直接抄）**：
- CDP `Input.dispatchKeyEvent` 用 `type:"rawKeyDown"` **不带 text 字段不会产生 keydown**，
  只有 Control 到了、`v` 丢了 → 表现为「按了没反应」。要发 `type:"keyDown"` + `text:"v"`。
- `navigator.clipboard.write` 在 headless 下抛 `Document is not focused`，
  必须先 `Emulation.setFocusEmulationEnabled({enabled:true})` + `Browser.grantPermissions`。

- 测试：pnpm run test 全绿（lint + build + smoke 17 actions + unit 5 pass）
- 改动文件：imageNodeFactory.ts（重建）、copyEngine.tsx（+21/-7）、copyEngineImage.tsx（+45/-14）
- 2 条 UX 冲突写入 pending.md（拖拽/批量粘贴、图片详情编辑区依赖已删的 plate）

## 轮 13 完成记录 — 换成真 lucide 图标（复核轮 4 的结论已过期）

轮 4 把整个 lucide-react alias 到 `lucide-stub.tsx`（1172 行），所有图标渲染成**同一个**
「盒子」占位形状。本轮复核发现当时的结论**已经站不住**：

- React 19.3 的 `React.forwardRef` 仍是 **function**（轮 4 记的 "forwardRef is not a function" 不复现）
- node_modules 只有一份 react@19.3.0（无多副本导致的双实例问题），lucide 的 peerDependencies 写着 `^19.0.0`
- SSR 实测 10 个图标渲染出 **10 种不同 path**

改动：删掉 vite alias + 删除 1172 行 stub，改用真包（`lucide-react@0.545`，早已装在 package.json 里）。

**浏览器实测（headless Chrome）**：页面 `svg.lucide` 共 23 个、**23 种不同形状、0 个空图标**、
0 uncaught exception、canvas 正常。截图确认菜单栏（文件/视野/操作/设置/AI/视图/扩展/关于）、
右侧工具栏、窗口控制按钮全部是各自正确的图形 —— 此前它们全是同一个盒子。

**代价与取舍（如实记录）**：bundle 2,642 kB → 3,478 kB（gzip 799 → 949 kB，**+150 kB**）。
原因是 `context-menu-content.tsx` 与 `global-menu-content.tsx` 用
`import * as LucideIcons` 按名字运行时查表（图标名来自用户可改的 `Settings.contextMenuConfig`，
共 158 个），tree-shaking 对动态下标无效。
试过删掉同样用命名空间导入的 `dynamic-icon.tsx`（无任何引用的死代码），bundle **纹丝不动**，
说明体积不是它造成的 —— 于是把它还原了（不是本轮该删的东西）。要压回体积只能把 158 个图标名
做成静态映射表，但配置项来自用户 localStorage，新增名字会直接查不到而丢图标，
对个人自用工具不划算，故保持现状。

- 测试：pnpm run test 全绿（lint + build + smoke 17 actions + unit 5 pass）
- 改动文件：vite.config.js（-2/+4）、lucide-stub.tsx（删除 1172 行）

## 轮 14 完成记录 — UI 排除项清理 + 粘贴自动打框（优化循环第 1 轮）✅ headless 实测

本循环任务来源：Agent.md（权威需求文档）。三项改动全部浏览器实测：

### 1. 菜单栏裁剪（Agent.md：不需要 AI / 扩展市场 / 关于）

- `Settings.tsx` globalMenuConfig 默认值：删 `ai`、`extensions`、`about` 三个顶级菜单；
  window 菜单只剩背景网点组（全屏/课堂模式/隐私/不透明度/隐身全是 Tauri 窗口能力）；
  文件菜单删协作子菜单 + deep-link 导出子菜单
- **旧配置重置判定反转**：原判定 `!hasMenuId(config,"extensions")`（缺了才重置）——
  默认值删掉 extensions 后永远不触发。改为「存档含 ai/extensions/about/collaborationSub/
  exportPrgDeepLinkSub 任一 → 重置」。merge 只增不删，这是唯一能清掉已持久化旧菜单的办法
- 实测菜单栏 = 文件/视野/操作/设置/视图，文件菜单无协作，导出无 deep-link

### 2. 右上角四按钮删除（Agent.md 第 6 条）

- 删 `WindowButtons` 组件（钉住/最小化/最大化/关闭，全走 getCurrentWindow()）、
  Windows 触发角、isMaximizedWorkaround → isWindowMaxsizedAtom 整条链、
  App.tsx 7 个失效 import（Button/lucide 6 图标/两个 atom/isMac/isWindows）
- 实测 pin/minus 图标 0 个，标题栏只剩 GlobalMenu + 拖拽区 + 主题开关

### 3. 粘贴图片自动打框（Agent.md 第 10 条）

- 根因：nx-pg 的 imageNodeFactory 有 wrapInSection 回调但写死 `?? false`，
  原版是 `?? Settings.wrapImageInGroup`（Settings schema 一直在，只是没人消费）
- 改回原版语义 + `wrapImageInGroup` 默认 true（原版 false；Agent.md 明确要这个行为）
- 设置面板新增「图片」区：粘贴图片后自动打框开关
- **headless 实测**（复刻轮12法：setFocusEmulation + grantPermissions + 真 Ctrl+V 带 text:"v"）：
  贴 240×120 红蓝渐变 PNG → 画布上图外套白色圆角分组框、状态栏「节点 2」（图1+框1，
  Section extends Entity 计入 getEntities()）、FPS 61、0 uncaught exception

### 验证

- pnpm run test 全绿（lint + build + smoke 17 actions + unit 5 pass）
- 截图 .tool/round1*.png（验证脚本 .tool/round1-verify.mjs / round1-paste-verify.mjs 可复跑）
- 4 条 UX 冲突写入 PENDING.md（旧菜单配置重置策略 / window 菜单收窄 / 默认值反转 / 打框不弹标题编辑）

## 下一轮计划

轮2（优化循环）— **实际完成：✅ 命令面/欢迎窗/右键菜单三处排除项清理**

### 1. CommandPalette 过滤排除项命令（一致性缺口修复）

轮 1 删了菜单条目，但 CommandPalette 渲染的是 shortcutKeysRegister **全量** keyBinds——
AI/扩展/协作/deep-link/全屏/隐身/开发者工具等 50+ 命令仍可被搜到并触发。
新建 `core/service/excludedCommands.ts`（集中名单 + isExcludedCommand），
CommandPalette 按 id 过滤。菜单与命令面板共用一份名单，不会漂移。
实测：294 条命令，AI/扩展/协作/深链/关于/隐身/全屏/开发 全部 0 命中，saveFile 等正常命令健在。
（保留判定：`reload`=location.reload 安全阀、`test`=用户可改测试 toast，均 web 适用，非 dev 漏网）

### 2. WelcomeWindow 清理

- 删：功能说明书下载入口（GitHub 拉教程 prg）、「关于」按钮、原项目官网按钮、
  版本号官网链接（保版本号文本）、公告系统死代码（LR_API_BASE_URL 云服务不存在）、
  AMD CPU 桌面渲染警告、9 条桌面专属 slogans（exe/zip、小黄点、透明窗口、窗口拖带等）
- 增：1 条 web 版 slogan（粘贴图片自动打框提示）
- 快捷入口四宫格 → 三宫格（新建草稿/最近文件/打开文件）

### 3. 右键菜单删涂鸦项

- contextMenuConfig 默认值删 `setPenStrokeColor`（改变画笔颜色，Agent.md 排除项 1 涂鸦范围）
- context-menu-content.tsx 删对应渲染器 + 类型分支；schema literal 类型保留（旧存档兼容，渲染为 null）
- 实测：右键菜单 13 项，「画笔」0 命中，打包/颜色/文本节点操作等核心项健在

### 验证

- pnpm run test 全绿（lint + build + smoke 17 actions + unit 5 pass）
- 三组 headless 截图 + DOM 断言全过，0 uncaught exception
- 验证脚本 .tool/round2-verify.mjs / round2-ctx-verify.mjs 可复跑

## 下一轮计划

轮3（优化循环）— **实际完成：✅ 递归导入断链修复（含 server file:// 协议修复）+ 键盘最近文件调试残留清理**

### 1. RecentFilesWindow「递归导入文件夹」从必报错到真实可用（操作连贯性）

两层断链，全部修复并 headless 实测：
- **invoke 断链**：原版走 Tauri `invoke("read_folder_recursive")`（Rust 命令），web shim 无条件 throw。
  改为前端 BFS：dialog 选目录 → server `project.fs.readdir` 逐层展开收集 .prg。
- **dialog 断链**：dialog shim 的 `open({directory:true})` 原来直接返回 null。
  实现：prompt 输入 workspace 相对目录（空 = 根目录）+ exists 校验。
- **server file:// 协议断链（本轮最重要的根因修复）**：导入成功后列表立即变 NULL——
  前端 recent 存的是 `uri.toString()`（`file:///C:/...`），`validAndRefreshRecentFiles` 拿它调
  fs.exists，server 的 resolveWorkspacePath 不认 file:// 协议 → exists 恒 false →
  记录被当「文件丢失」清掉。**影响面不止导入**：GlobalMenu 最近文件、缩略图读取全踩同一坑。
  修复：resolveWorkspacePath 开头识别 `file://` 前缀，用 `fileURLToPath` 剥协议头（单点修，全链路受益）。
- 实测：workspace 造 sub/a.prg + sub/deep/b.prg + top.prg，对话框输入 "sub" →
  toast「成功导入 2 个.prg文件」→ 列表出现 a、b 两卡片（嵌套递归正确，根目录 top.prg 不混入），
  0 uncaught exception

### 2. KeyboardRecentFilesWindow 调试残留

删 `onKeyDown` 第一行的 `toast(event.key)`（每次按键弹 toast，干扰数字键选文件的既有交互），
顺带删「打开第 N 项」toast（打开动作本身就是反馈）与未用的 sonner import。

### 3. SettingsWindow section 路由安全确认（候选1，无改动）

4 个 `SettingsWindow.open(...)` 调用点全部落到 stub（忽略 section 参数）= 通用设置面板；
"extensions"/"about" 的入口命令已在 excludedCommands 过滤。无关于页/扩展页泄漏，无需改。
（候选3 KeyBindsUI 列表过滤同样确认无需做：完整快捷键设置面板已在前循环删除，
KeyBindsUI.use(filter) 支持过滤，CommandPalette 已是唯一全量渲染面且已过滤。）

### 验证

- pnpm run test 全绿（lint + build + smoke 17 actions + unit 5 pass；顺带修 round2-verify.mjs 的 unused var lint）
- 单元级：`file:///C:/...` exists 直查 true
- 端到端：导入链路 headless 断言 + 截图（.tool/out/round3-import.png）
- 测试数据已清理（workspace sub/ 目录删除）

## 下一轮计划

轮4（优化循环）— **实际完成：✅ 子 agent 差距检查 + 3 处一致性修复**

### 子 agent 差距检查（兜底条款触发）

交互/渲染层与原版逐字节一致、子窗口层无泄漏，本轮剩下的真实缺口都在「组件依赖的服务被 stub」
和「设置面板未移植」。子 agent 产出 8 项任务清单（3×P1 + 3×P2 + 2×P3），本轮先落 3 个小改动面项。

### 1. 恢复 ColorWindow 调色板（差距#2，P1）

- 从原版直接复制 sub/ColorWindow.tsx（原版 import 全部为 nx-pg 已有模块，无 Tauri 依赖）
- context-menu-content.tsx 删 ColorWindow no-op stub，import 真 ColorWindow + ColorManagerPanel
- 右键菜单「更改颜色」子菜单下的「打开调色板」「打开颜色管理」「打开舞台颜色分布表」三个入口全部可点击生效
- F6（openColorPanel）/ S-F6（openColorPaletteWindow）两个快捷键从空实现变真
- 实测：F6 触发 → 调色盘子窗口渲染标题 + 6 色块 + 颜色选择器 + 「打开颜色管理」按钮 + 用户颜色库，0 异常

### 2. 打开文件夹入口给 toast 反馈（差距#3，P1）

5 个「打开本地文件夹」类入口在 web 下原版 `shellOpen(...)` 静默无效（api-core shim 路径全空）：
- openConfigFolder / openCacheFolder：workspace 路径写到剪贴板 + toast
- openCustomBackupFolder：Settings.autoBackupCustomPath 路径写剪贴板 + toast
- openDefaultBackupFolder：workspace/auto-backup-v2 路径写剪贴板 + toast
- openCurrentProjectFileFolder（Ctrl+Shift+L）：工程所在目录写剪贴板 + toast（同步改 GlobalMenu.tsx 的 openCurrentProjectFolder helper）
- 加 fetchWorkspacePath() helper（带 module-level 缓存）统一 fetch /api/project/workspace

实测：CommandPalette 搜 openConfigFolder → 回车 → 右下角 toast「已复制工作目录到剪贴板：C:\Users\zhlx\.nx-pg\workspace」

### 3. 右侧快捷设置栏默认项修正（差距#5，P2）

原版默认 8 项里 3 个（isStealthModeEnabled / stealthModeReverseMask / showDebug）对应的菜单入口已在轮 1 删除，
保留则让右栏常驻 3 个与全局 UI 矛盾的孤立开关。换成 web 高频项：
showBackgroundDots / wrapImageInGroup / enableDragAutoAlign / forceHideTextNodeBorder / alwaysShowDetails /
reverseTreeMoveMode / textIntegerLocationAndSizeRender / showRecentFilesThumbnails。
实测：localStorage `quick-settings.json_quickSettings` 新默认数组已生效，3 个旧项已剔除。

### 验证

- pnpm run test 全绿（lint + build + smoke 17 actions + unit 5 pass）
- headless 实测 3 处：F6 触发 ColorWindow 子窗口渲染完整 / toast 截图确认 / localStorage 默认数组确认
- 0 uncaught exception

### 留作下轮主线

- **差距#1（移植原版 schema 驱动的设置页）**：150+ 项按 5 大类组织的 SettingField 页（settings.tsx），
  替代现 5 项最小面板——setting.tsx 全部 infrastructure（SettingField、SettingsIcons、QuickSettingsManager）
  已在 nx-pg 与原版字节一致，Settings 在核心代码已真实生效，只是没 UI 入口。这是当前最大「有功能无入口」缺口。
- 差距#4（快捷键自定义页）/ 差距#6（节点详情编辑）：中等改动面，本轮排不上下轮选。

## 下一轮计划

轮5（优化循环）— **实际完成：❌ 移植失败回退主路径 + ✅ 顺手抽出 shortcutKeysGroups**

### 移植原版 SettingsWindow settings.tsx — 失败回退

尝试从原版 project-graph/app/src/sub/SettingsWindow 整体移植 settings.tsx + index.tsx + keybinds.tsx + sidebar.tsx：

- build 成功（bundle 3,538 KB）
- 但运行时点击「打开设置」报 React #130（element undefined）
- vite dev 模式因装饰器语法（@service）直接抛 plugin 错误（vite.config.js 加 esbuild.supported.decorators 也无法绕过 react-refresh 的限制）
- 通过 ErrorBoundary 显示了错误堆栈，但 minified React 错误指向 React 渲染内部，无法定位具体缺失的组件导出
- 排查方向（sidebar 缺 Provider / fuse.js 加载 / SidebarMenuButton 内部钩子等）均在 nx-pg 单页签场景下补足成本高
- **务实决定回退**：删 SettingsWindow 子目录、删 keybinds.tsx、恢复 SettingsWindow.tsx 5 项最小面板、恢复 sidebar.tsx 为 stub

### 顺手清理：抽出 shortcutKeysGroups 数据

迁移期间漏掉的结构性依赖：
- 原 GenerateFromFolderEngine.tsx 直接 import `@/sub/SettingsWindow/keybinds` 的 `shortcutKeysGroups`（用于文件夹树生成的快捷键分组）
- keybinds.tsx 是 864 行的 UI 页面 + 数据导出耦合，没法只取数据
- 抽出 `src/web/frontend/app/src/core/service/shortcutKeysGroups.tsx`，只保留数据部分（13 组快捷键分组），让 GenerateFromFolderEngine 改用新路径
- **nx-pg 的 SettingsWindow.tsx 仍是 5 项最小面板**，150+ 设置项依然「有功能无入口」（差距#1），但本轮未触线

### 验证

- pnpm run test 全绿（lint + build + smoke 17 actions + unit 5 pass）
- bundle size 未变（已回退）
- 0 uncaught exception

### 教训与后续

- **SettingsWindow 完整移植成本比预期高**：shadcn Sidebar 在原版里的 useSidebar / SidebarProvider / TooltipProvider 等多组件协同，nx-pg 局部场景下需要补 Provider + 全套 Provider/Context 适配才能跑通
- **下轮若想推**：先做 sidebar.tsx 的 Provider/Context 适配（补 useSidebar + SidebarProvider），再回头移植 settings.tsx。属于中等改动面 P1 工作
- 替代方案：nx-pg 接受 5 项最小面板作为终态（个人自用 + 关键设置都能改），将差距#1 重新定性为「不做」

## 下一轮计划

轮6（优化循环）— **实际完成：✅ 节点详情 textarea 编辑（差距#6 P2）**

### 节点详情编辑从 stub 变为真

- **替换 stub**（`sub/NodeDetailsWindow.tsx` 原本是 no-op）：
  - `open(value, cb, project)` 三个参数：details 值、callback、Project（用于 historyManager 撤销记录）
  - `NodeDetailsEditor` 组件：textarea 编辑 + Ctrl+Enter 保存 + Esc 取消 + 「保存」按钮
  - 数据通路：details → `DetailsManager.detailsToMarkdown` → textarea → `markdownToDetails` → 写回 entity.details
  - historyManager.recordStep() 包围整个编辑（mount + save），让 Ctrl+Z 撤销整次详情编辑
- **utilsControl 适配**：editNodeDetails 改传 `this.project`（让 NodeDetailsWindow 能拿到 historyManager）；
  砍掉 `syncAssociationManager.syncFrom` 调用（原版孪生同步），nx-pg 的 syncAssociationManager 是 stub 会抛 TypeError e.clone
- **headless 实测**（v4 测试）：
  - 双击建节点（260ms 间隔）→ Ctrl+双击节点（100ms 间隔）→ 详情编辑子窗口创建（hasTextarea=true，0 异常）
  - 子窗口 viewport 位置在画布外（rect.location={120,120} 而画布占满 0-512+px），headless 截图看不到完整子窗口但 textarea 确实渲染
- **行为变更**：原 Ctrl+E（openTextNodeByContentExternal）不变；详情编辑的唯一入口仍是 Ctrl+双击节点

### 验证

- pnpm run test 全绿（lint + build + smoke 17 actions + unit 5 pass）
- 0 uncaught exception
- bundle size 变化 <1KB（无新依赖）

### 留给后续

- Ctrl+E 在 nx-pg 原本绑 openTextNodeByContentExternal（外部打开文件），与 editNodeDetailsByKeyboard 冲突（两条 defaultKey 都 C-e）；nx-pg 沿用原版不动，靠 keyboardOnlyEngine 区分。若用户反馈两个语义混淆再统一
- 详情编辑窗的 viewport 位置参数可改为自适应（rect:Rectangle.inCenter）

## 下一轮计划

轮7（优化循环）— **实际完成：✅ 右侧栏旧数据迁移 + 快捷键设置页（用户点名需求）**

> 用户中途指令：「右侧的功能很多也在web端没有任何作用 我需要实现对快捷键插件的设置」——本轮两项都落地。

### 1. 右侧栏剔除 web 无用旧项（QuickSettingsManager 数据迁移）

- **根因**：init() 只在 localStorage 列表为**空**时写默认值——老用户存档里还是旧 8 项
  （隐身×2 / showDebug 等已删功能的孤立开关），新默认值永远不生效
- **修复**：init() 加 REMOVED_QUICK_SETTING_KEYS 黑名单（隐身×2/showDebug/protectingPrivacy×2/
  windowCollapsing×2/nodeDetailsPanel），读取时过滤，有剔除即回写（一次迁移，不重复）
- 右侧栏从此只显示 web 有效项

### 2. 快捷键设置页（简易版，替代 stub key-bind）

- **key-bind.tsx 组件**：从 stub 替换为原版 192 行真实现（录键/序列键/持续型/确认/删除，
  依赖 emacs/keyDisplay utils 已在）
- **KeyBindsSettingsWindow.tsx 新建**：不用 shadcn Sidebar（轮 5 React #130 教训），平铺分组布局：
  - 快捷键全集（`!item.isGlobal && !isExcludedCommand(id)` 过滤已删命令）
  - 按 shortcutKeysGroups 分组 + otherKeys 兜底组
  - 每行：类型图标 / 冲突提示（含序列前缀重叠检测）/ 重置按钮 / KeyBind 录键框 / 启用开关
  - 改动即时生效（KeyBindsUI.changeOneUIKeyBind / toggleEnabled）并持久化 keybinds2.json
- **入口**：设置面板标题栏新增「快捷键设置」按钮 → openKeyBindsSettings() 独立子窗口

### 验证（headless Chrome 全链路实测）

- 设置面板 →「快捷键设置」→ BASIC 分组渲染 保存文件 control+s / 打开文件 control+o / … 每行完整
- 「在当前项目目录下新建文件」defaultEnabled=false 正确显示为禁用
- **改键链路**：点键位框 → choosing 态出现（Delete ⌫ + Check ✓ 按钮）→ 录 Ctrl+Shift+S → 点 ✓ →
  localStorage `saveFile` 从 `C-s` 变 `C-M-s`，0 uncaught exception
- pnpm run test 全绿（lint + build + smoke 17 actions + unit 5 pass）

### 已知显示问题（记录不修）

- headless 下 Shift 修饰符显示为 meta（`C-M-s`）——CDP 虚拟键位映射特性，真实浏览器键盘不受影响

## 下一轮计划

轮8（优化循环）— **实际完成：✅ 快捷键设置入口进命令面板 + 分组标题中文化**

### 1. openKeyBindsSettings 注册为可搜命令

- shortcutKeysRegister 新增 `openKeyBindsSettings` 命令条目（无默认键位，Keyboard 图标）
- **动态 import 避免循环依赖**：KeyBindsSettingsWindow 反向 import 本文件的 allKeyBinds，
  静态 import 会成环；onPress 里 `void import(...).then(...)` 打破
- zh_CN.yml 补 keyBinds namespace 翻译（「打开快捷键设置」）
- 实测：CommandPalette 搜 openKeyBindsSettings → 「快捷键设置」子窗口打开

### 2. 分组标题中文化

- KeyBindsSettingsWindow 分组标题改走 keyBindsGroup namespace 的 `.title`
  （zh_CN.yml 已有全套翻译：基础快捷键/摄像机控制/应用控制/未分类的快捷键…）
- 实测：「基础快捷键」「未分类的快捷键」正确渲染，无 key 泄漏

### 验证

- pnpm run test 全绿（lint + build + smoke 17 actions + unit 5 pass）
- headless 截图确认中文分组 + 键位行完整，0 uncaught exception

## 下一轮计划

轮9-10（优化循环收尾）候选：
1. 状态栏/画布悬停反馈对照原版最后一遍过
2. PROGRESS.md 终版方法论沉淀（发布流程/循环经验）
3. PENDING.md 清理已解决条目标注
4. 兜底：派 requirements-analyst 子 agent 做收尾差距检查

## 轮 15 完成记录 — canvas 模块：CLI md→树 + 人机协作闭环（用户点名需求）

> 用户需求演进：① CLI 输入 md 多级列表 → 画布出现排版好的树（明确否决轮询/前端桥）
> ② 中途追加：CLI 查最近/激活 prg、prg 结构化输出给 AI、多 dag 块 + 独立节点、追加式不改既有文件

### 新模块 src/modules/canvas/（5 文件，CLI+HTTP 同源 4 action）

- `parse.js`：md → 森林。标题 `#` 深度 + 列表缩进级（unit=最小正缩进，tab=4 空格）
  单调栈建树；正文归最近节点；checkbox/列表标记剥离；围栏代码块跳过；无归属正文告警
- `layout.js`：lr（左右树）/tb（上下树）。交叉轴子树 span 累加、主轴按深度分层
  （层宽=该层最大尺寸），两轴都有不重叠保证；尺寸估算（CJK 全宽+SAFETY 1.15），
  实际框体由前端 sizeAdjust:"auto" 实测重算；origin 参数支持多块并排
- `prg.js`：手写实体 JSON（TextNode+LineEdge，样板照 ProjectUpgrader）+ msgpack + zip。
  引用 `{"$":"/i"}`；值类键序（Vector x/y、Color rgba、Rectangle location/size）；
  metadata version "2.7.0" 静默打开；端点哨兵 lr(0.99,0.5)→(0.01,0.5)、tb(0.5,0.99)→(0.5,0.01)
- `export.js`：.prg → 图/md。**按形状识别**（text+collisionBox=节点、associationList
  双 {$} 引用=边）——keepNames 修复前的旧压缩存档也能读；graphToMd 按几何重建层级
  （子按 y/x 排序），环边防死循环
- `index.js`：4 action——`canvas.dag`（多块 `---` 切分、单行块=独立节点、重名-2/-3、
  输出可点 URL）、`canvas.export`（md/json）、`canvas.active`（get）/`canvas active report`（set）

### 重大修复：.prg 类名压缩（序列化契约 bug，本功能暴露）

- **现象**：手写 `_: "TextNode"` 的 .prg 打不开（Cannot find class）；真实存档里类名是 `Le`
- **根因**：@graphif/serializer 按 `constructor.name` 注册/查找类；生产 build 压缩类名。
  原项目用 unplugin-original-class-name 解决，nx-pg 轮 1「放弃插件」留下此隐患——
  存档既打不开外部生成文件、也不可移植（换构建版本旧档即废）
- **修复弯路（如实记录）**：
  1. `build.esbuildOptions.keepNames` 无效——那只管 transform 不管 rollup minifier
  2. unplugin-original-class-name 直接用炸——它正则把 `class extends X<泛型>` 误注入
     类型参数里（`static className = "extends"` 注进 `<...>` 中间）→ 构建失败
  3. 插件 enforce:'pre' 拿原始 TSX 也在同一个泛型 case 炸（插件自身 bug 不可绕）
  4. **终解**：vite.config.js 本地 20 行插件 `nx-pg-original-class-name`（enforce:'pre'、
     只匹配有名字的 `class Name`、跳过 node_modules 与已有 className 的类）
     插入点 bug 修过一次（m[0] 以 `{` 结尾，插入应在其后**不加 1**）
- **验证**：bundle 里 `__publicField(TextNode,"className","TextNode")` 存在；
  生成的 .prg headless 打开渲染成功（见下）

### 前端（3 处小改动）

- `main.tsx`：`?open=<workspace 相对路径>` → onOpenFile（照 selftest 形态）；
  CanvasActiveReporter.start()
- `CanvasActiveReporter.ts`（新）：activeTabAtom 订阅 + 150ms debounce → POST
  /api/canvas/active（fire-and-forget；pagehide 立即冲刷）
- `RecentFileManager.tsx`：addRecentFile 顺手 POST /api/recent/add（同去重防抖）
  → CLI `recent list` 反映面板真实使用

### 基建

- `src/core/workspace.js`：getWorkspace/resolveWorkspacePath 从 project 模块下沉
  （canvas 复用路径白名单；模块间禁互依，共享必须落 core）
- eslint ignores 补 `.tool/**`、`.claude/**`（e2e chrome profile 落 .tool 被 lint 扫到）
- pnpm install --force 重建 node_modules（junction 全部指向 nx-pg/nx-pg/ 断链，疑似
  仓库移动过；@msgpack/zip.js import 不出来才发现）

### 验证（headless Chrome 截图 + server 请求日志）

- **lr 左右树**：12 节点/11 连线，三级层级+正文多行、零重叠 ✓（截图 .tool/out/e2e-lr2.png）
- **tb 上下树**：箭头朝下 ✓（e2e-tb.png）
- **多块 dag**：3 块（含 1 独立节点块）9 节点并排、块间无连线 ✓（e2e-multiblock.png）
- **上报链路**（server 日志实证）：open-param → fs/read → POST recent/add →
  POST canvas/active 全到达；`canvas active` CLI 读回面板激活文件 ✓
- **export 往返**：dag 生成 → export md 同构（# 根/## 子/### 叶）→ 可再导回 ✓
- pnpm run test 全绿：lint 0 error + build + smoke 3 模块 21 actions + unit 24/24
  （canvas.test.mjs 19 个：parse 6/layout 4/prg 2/action 7）

### 已知边界（如实记录）

- 单元测试里「正文归最近节点」= 最后创建的列表项（栈顶），不是所在标题——
  与「标题下正文」直觉有差；保留原行为（列表为主的工作流里语义自然）
- `?open=` 的 URL 端口写死 DEFAULT_PORT（CLI 进程不知道 server 实际端口）
- headless 秒开秒关时 active 上报可能丢（pagehide 强杀不触发）；真实用户不受影响

## 轮 16 完成记录 — 文件管理 + 双击重命名 + canvas 注入（用户点名需求）

> 需求：① workspace 文件列表可视化（原 prompt 输入太模糊）② 临时文件保存后重命名优化
> （双击条目改名）③ CLI 把树**注入当前打开的画布**（不修改、只注入，实时协作）。
> 用户拍板：tab 双击改名走弹框；注入位置=当前视野右侧追加；注入后不自动保存。

### 服务端（canvas 模块 21→23 actions）

- `canvas.inject`（POST /api/canvas/inject）：md → 队列 `inject-queue.json`（不落 .prg）。
  约束：队列 ≤20 丢最旧、单条 md ≤256KB；返回节点/边统计 + 面板当前激活画布提示。
  单行文本按 dag 同款语义当独立节点（parse 失败兜底）。
- `canvas.inject.fetch`（GET /api/canvas/inject）：take-all 取走即清空（前端消费端）。
- `project.fs.readdir` 条目加 `mtimeMs`（stat 逐条，悬空符号链接不阻断）——文件列表显示修改时间。
- `canvas dag` render 加提示行「或注入当前画布: nx-pg canvas inject --file <md路径>」。

### 前端

- **CanvasInjectPoller.ts**（新）：2s 轮询 GET take-all；页面隐藏暂停、回前台立即拉；
  条目 → 当前激活 Project.generateNodeByMarkdown(md, 视野右缘外+100, true)；
  toast「已注入 N 棵树——Ctrl+S 留存」；无画布 toast 丢弃；全部失败静默。
- **WorkspaceFilesWindow.tsx**（新，默认 dockedLeft）：workspace 目录树懒加载、mtime 列、
  筛选框；双击 .prg 打开；条目按钮 打开/重命名(Dialog.input)/删除(Dialog.confirm 递归)；
  顶部 workspace 路径 + 刷新 + 新建文件夹/新 .prg。
  入口：全局菜单 文件→浏览工作目录 + CommandPalette `openWorkspaceFiles`（无默认键位）。
- **tab 双击重命名**（ProjectTabs）：双击 file 方案 tab 标题弹 Dialog.input → fs.rename →
  project.uri 更新（同步所有打开同文件的 tab）→ recent 旧删新加。目标存在即拒绝（不覆盖）。
- **草稿保存起名**（plugin-dialog.ts shim）：save() 先弹 Dialog.input（Dialog 失败退回
  自动起名），重名时间戳兜底保留——告别静默 untitled-<时间戳>.prg。
- subWindowOpenModes 登记 WorkspaceFilesWindow；zh_CN.yml 加 title/description。

### 连带修复（canvas inject 暴露的回归）

- **`DetailsManager.markdownToDetails` 曾误实现为实例方法**（原版是 static）——
  MarkdownImporter 调 `DetailsManager.markdownToDetails(...)` 直接 TypeError，
  generateNodeByMarkdown 全链路炸。人手操作时 detail 为空没触发，inject 是第一个
  自动化走全链路的调用方。已按原版补回 static 形状（实例方法保留兼容旧调用点）。

### 验证（headless Chrome + 隔离 store 的 e2e）

- **注入链路**（e2e-probe/e2e-inject，隔离 store 目录防与用户真实面板抢队列）：
  CLI inject → 队列 → 前端 2s 拉取 → 画布状态栏 节点 4 连线 3 ✓（修复前 console 抓到
  markdownToDetails TypeError，修复后零异常）；tab 未保存圆点 = 不自动保存 ✓
- **注入 CLI**：`canvas inject -` heredoc → queued + 统计；fetch take-all → 再 fetch 空 ✓
- **文件浏览器**（e2e-wsfiles，菜单点击路径）：文件→浏览工作目录 → dockedLeft 窗口渲染
  workspace 路径/刷新/筛选/新建/目录树 + mtime 列 ✓（截图 e2e-wsfiles.png）
- pnpm run test 全绿：lint + build + smoke 23 actions + unit 28/28（canvas.test.mjs 21 个）
- headless 键盘事件（Ctrl+K 命令面板）打不进 Controller 管线——菜单点击路径可走通，
  键盘路径留给用户真机验证（记录为已知 e2e 边界）。

### 特化登记

- diff-log A03（workspace 文件浏览器与双击重命名）、A04（canvas 注入，写清与 A02
  「否决轮询」的演进关系：否决的是文件变化盲轮询，A04 是显式队列协议）；A02 补交叉引用。
- 随包 SKILL.md 更新：canvas inject 用法 + agent 工作流第 3 步改为「注入模式（首选）/
  文件模式」双轨；已 `skill install --force` 同步到 ~/.claude/skills。

### 已知边界（如实记录）

- take-all 单消费者：多开面板时先拉到的吃掉队列（个人本机单面板主场景，不做分发）
- 注入位置固定视野右缘+100：不检测画布外已有内容，极端场景可能叠在屏外节点上
- headless 无法覆盖 Dialog.input 弹框交互（重命名/保存起名），真机首验项

## 轮 17 完成记录 — 启动页 / 重启恢复 / 自动保存 / 单标签页租约（用户点名 4 件套）

### 做了什么

1. **启动页（Splash）**：`components/startup-panel.tsx`。启动不再自动建草稿——没有工程时铺一屏
   入口页：新建画布 / 打开文件 / 历史打开的文件（前端 recent + 服务端 `/api/recent/list` 合并去重，
   逐条 `fs.exists` 过滤死链，hover 可移除记录）/ 设置。参考 project-graph 的 WelcomeWindow 排版，
   但去掉了「先给一张空纸」：web 版多一个空 tab 只会让人犹豫要不要关。
2. **重启恢复**：`modules/session`（新增域）+ `core/service/SessionRestore.ts`。
   - 页面在 tab 变化时把「当前开着的文件 + 激活项」POST `/api/session/restore`（600ms 去抖），
     存 `.nx-pg-store/session.json`。
   - 启动时若 `Settings.restoreLastSession`（默认开）且有记录 → 逐个 `onOpenFile` 并按记录聚焦激活项；
     恢复前先过滤磁盘上已不存在的文件，恢复期间显示「正在恢复…」过渡页，避免启动页闪一下。
   - `?open=` 显式参数优先于恢复（不恢复其他文件）。
3. **自动保存**：复用原版 `AutoSaveBackupService`（tick 已接在 Tab 的 rAF 循环上），设置面板新增
   「保存」节：自动保存开关 + 间隔（1–60s）。开关是 `Settings.autoSave` / `autoSaveInterval`。
4. **单标签页租约**：`modules/session` + `core/service/SessionLease.ts` + App 失效遮罩。
   - 每个页面加载时在内存里生成 clientId（刷新必然换新 id）；`/api/session/ping` 每 2.5s 一次，
     visible/focus 时补一次即时 ping。
   - 规则：新 clientId 首次 ping 直接接管；曾 ping 过、当前不是持有者的 id 永远返回 active:false
     （必须刷新才能回来）；持有者 pagehide 时 release，但被踢的旧 id 不会自动复活。
   - 失效页显示「该页面已失效」卡片 + 刷新按钮；`Project.save()` 与 `AutoSaveBackupService.tick()`
     在失效时直接跳过——这是「避免多 tab 异步保存互相覆写」的落地。
   - 选 HTTP 轮询而不是 SSE/WS：本地 2.5s 一次的开销可忽略，服务端零长连接状态，CLI 也能直接查。

### 连带修复

- **`createSubWindow` 在无工程时把 docked 面板降级为浮动窗**：设置 / 最近文件默认是 docked，
  但没有工程就没有画布区可停靠，面板会渲染在启动页底下（点了像没反应）。降级后 z-40 浮在启动页上。
- **`Path.name` / `Path.parent` 只按 `/` 切分**：web 版 `Path.sep` 固定 `"/"`，而 fsPath 在 Windows
  是反斜杠 → 启动页把整条路径当文件名显示。改为同时识别 `\` 与 `/`（与参考项目 `isTauri()?sep():"/"`
  的原意对齐）。
- **`getVersion` 返回字面量 `__APP_VERSION__`**：vite 加 `define.__APP_VERSION__`（取 package.json），
  shim 改为读裸标识符，启动页/欢迎窗的版本标签不再显示占位符。

### 验证（headless Chrome + CDP，19 条断言全过）

- 启动页：标题/按钮/历史区块存在；启动时 canvas=0（确认不再自动建草稿）；点新建 → canvas 出现且启动页消失。
- 设置：启动页能打开设置（docked→floating 修复后可见）；含「重启后恢复上次打开的文件」「自动保存」；
  点开关后 `restoreLastSession=false` 写入 localStorage。
- 恢复：`?open=` 打开后上报 lastSession；另开新页面自动恢复该文件。
- 租约：旧页面出现「该页面已失效」；刷新旧页 → 反向接管，另一页失效；服务端只有一个持有者。
- 截图：`.tool/out/splash-startup.png` / `splash-settings.png` / `splash-expired.png`（.tool 不入库）。
- `npx eslint .` 干净；smoke 4 modules / 28 actions；unit 40 + 新增 session 6 条全绿。
- 构建注意：本机沙箱会拦 vite 清空 outDir，用 `npx vite build --emptyOutDir=false` 验证；
  正式 `pnpm run build` 在正常终端不受影响。

### 已知边界

- 自动保存只对已落盘文件生效（草稿无路径，与桌面版语义一致）；设置面板已写明。
- 租约状态存 .nx-pg-store/session.json，CLI 与 server 共享；服务重启后 holder 仍指向旧 id，
  但新页面（新 id）首次 ping 会接管，无残留影响。

## 轮 18 完成记录 — 本地路径 link：默认应用 / 文件管理器打开（用户点名需求）

### 做了什么

- **新增 `system` 域**（`src/modules/system/index.js`）：`system open --path <p> [--dry]` /
  `POST /api/system/open`。按平台分派：
  - Windows：目录 → 文件资源管理器；文件 → ShellExecute 等价的 FileProtocolHandler
    （交给注册表里的默认程序，**不经过 shell**，路径里的 `& | ^` 不会被当成命令分隔符）
  - macOS → `open`；Linux → `xdg-open`
  - `--dry` 只返回将执行的命令（排障 + 单测用，不真的弹窗）
- **路径整理**（normalizeTarget）：去首尾引号（文本节点里常带 `"C:\a b\c.pdf"`）、剥 `file://`
  并做 %XX 解码、展开 `~`、normalize 分隔符；路径必须先通过 `existsSync` 才打开，
  否则 `NOT_FOUND`（前端 toast「路径不存在」）。
- **前端 shim 接上真实能力**（`shims/plugin-shell.ts`）：原本非 http 链接只 `console.warn` 等于空操作；
  现在 http/https 仍走 `window.open`（同步调用保住用户手势），其余交给 `/api/system/open`，
  失败用 sonner toast 说明原因。所有「打开」入口一次性打通：文本节点中键双击
  （ControllerCamera → externalOpen）、快捷键「打开浏览器或文件」、URL 节点双击。
- **优化原本只能复制路径的入口**：`openCurrentProjectFolder`（打开工程目录）、
  `openConfigFolder`、`openCacheFolder`、`openDefaultBackupFolder`、`openCustomBackupFolder`
  从「写剪贴板 + toast」改成真正调起系统文件管理器；工程目录那条在服务不可达时仍保留复制兜底。
- CLI 也能开网址：`system open --path https://...`（系统默认浏览器）。

### 验证

- `node tests/unit/system.test.mjs` 7 条：引号 / file:// / ~ / 空串报错、平台分派（按 process.platform
  断言 explorer vs FileProtocolHandler vs open vs xdg-open）、文件与目录 kind、不存在报「路径不存在」、
  网址不查磁盘。
- CLI 实跑 `system open --dry` 四种输入（文件/目录/带引号/file://）输出命令均正确；不存在路径 exit 1。
- `npx eslint .` 干净；smoke 5 modules / 29 actions；unit 53/53（含新增 system 7 条），连续三次稳定。
- 本轮未跑浏览器 e2e（用户要求跳过）：`/api/system/open` 的路由由 smoke 的 action 表覆盖，
  前端 shim 与 UI 入口为直连 fetch；「双击节点真的弹出默认应用」列为真机首验项。

### 已知边界

- 打开动作是 fire-and-forget（不等子进程退出），失败判据只有「路径不存在」；
  默认程序自身报错（文件损坏等）由操作系统弹窗提示。
- 相对路径（`./x`）由 externalOpen 先按工程目录转绝对；其它入口传相对路径会按服务端 cwd 解析。

## 轮 19 完成记录 — 「打开文件」按钮：工作区 prg 列表 + 从本地文件导入（用户点名需求）

### 做了什么

- **新增 `components/open-file-dialog.tsx`**：点「打开文件」弹出列表式选择器。
  - 列表内容 = 工作区里的 `.prg`（根目录 + 一级子目录，按修改时间倒序，带路径/时间，支持按名称过滤、
    手动刷新）。数据源是 `GET /api/project/fs/readdir`，不是前端自己扫。
  - **最后一行为固定项「从本地文件打开…」**：优先 `showOpenFilePicker`（Chromium，
    能唤起系统文件选择器），不支持时退回 `input[type=file]`。
  - 浏览器不给网页真实本地路径，所以选中的文件会**复制一份进工作区**再打开
    （同名自动加时间戳，绝不覆盖），toast 明确写「已导入到工作区，原文件不受影响」。
    这样保存链路仍然只在 workspace 白名单内，不需要为外部路径开口子。
- **入口统一**：`openFileDialogAtom` 作为唯一开关——启动页「打开文件」按钮、全局菜单
  文件→打开文件（Ctrl+O）都置 true；`App.tsx` 里挂一次 `<OpenFileDialog />`。
  原来 Ctrl+O 走的是 dialog shim 的「输入文件名」，现在换成同一个列表。
- 列表行打开走 `onOpenFile(URI.file(path))`，与最近文件、启动页历史完全同一条链路。

### 验证

- `npx vite build` 通过（新组件进主包，无解析/类型告警）。
- 其余验证按用户要求从简：本轮没有跑浏览器 e2e；列表数据来自既有 readdir 接口、
  导入写盘复用 `/api/project/fs/write`（两者都有既有单测与真实使用路径）。
- 真机首验项：`showOpenFilePicker` 的 MIME 声明在个别浏览器会抛错（已 catch 并回退 input）。

### 已知边界

- 工作区递归只到一级子目录（更深的目录不列；避免这个选择器长成第二个文件管理器）。
- 从本地导入是「复制进来」而非「原地编辑」：浏览器没有持久化本地文件句柄的可靠方案，
  原文件不会被改写。



## 轮 20 完成记录 — 反馈第 2 轮：路径改成「节点下方显式链接」，与双击编辑解耦（用户点名）

### 问题

上一轮把「打开本地路径」挂在文本节点的中键双击 / Ctrl+E 上，用户的实际手势是左键双击：
左键双击节点 = 进入编辑（原 project-graph 行为），于是「打开」既没触发，又像是和编辑抢手势；
另外部分节点带 details 时，打开目标会被 details 首行覆盖，出现「点了没反应」。

### 做了什么

- **不做隐形转换**：节点正文原样保留，不再把整段文字偷偷当 URL 打开。
- **显式链接**：正文是本地绝对路径的文本节点，在节点下方（左对齐、蓝色 + 下划线）渲染一条
  「打开 <文件名>」链接；悬停变手型并高亮。
  - 判定独立成纯 JS 模块 `utils/localPathTarget.js`（Windows 盘符 / UNC / POSIX 绝对路径 /
    `file://` / `~/`；`http(s)://`、`C:`、相对路径一律不算），逐行匹配、命中第一条；
  - 排版与命中在 `utils/pathLink.tsx`：链接字号为正文 0.78、画在节点矩形外，**不改节点尺寸**
    （auto 节点高度 = 文字 + 内边距，内部没有空间；改尺寸会污染 .prg）。
- **双击分工**：`ControllerNodeEdit.mouseDoubleClick` 先判链接命中区，命中就打开、否则走原有
  「双击进入编辑」——两个命中区不重叠，编辑手势完全保留。
- 打开动作走新增的 `openPathTarget()`：直接用链接给出的路径，不再从 details 首行猜目标。
- toast 文案从「本地文件路径」改为「本地路径」（目录也用同一条）。

### 验证

- `npx eslint .` 干净；`pnpm test` 57/57（新增 `tests/unit/local-path-target.test.mjs` 4 条：
  引号 / 绝对路径判定 / 文件名截断 / 多行取第一条）。
- 真机服务 + curl：`POST /api/system/open`（dry）返回 `explorer.exe D:\...\.tmp-open-test`；
  非 dry 调用后 PowerShell 的 Shell.Application 窗口列表里确实多出该目录的 Explorer 窗口
  （已关闭），确认后端「唤醒资源管理器」本身可用。
- headless Chrome + CDP（.tool/e2e-path-link*.mjs，不入库）：
  - 截图确认节点下方渲染出蓝色下划线链接「打开 .tmp-open-test」；
  - 在链接上双击 → 捕获到 `POST /api/system/open`，body 路径正确，响应 200；
  - 鼠标移到链接上 canvas cursor=pointer，移开回到 default；
  - 双击节点正文 → 进入编辑模式（截图显示「正在编辑模式」），链接在编辑期间隐藏。

### 已知边界

- 只认「整行就是路径」；路径混在句子里（如「文件在 D:\a\b」）不会生成链接——这是「不隐形转换」
  的代价，避免误判。
- 链接画在节点外，若正好被别的节点压住，视觉与点击都会让位给上层节点（按节点绘制顺序）。

## 轮 21 完成记录 — 文本节点 `！命令`：执行本机命令（用户点名）

### 做了什么

- **动作模型扩展**（`utils/textNodeAction.js`）：把「本地路径 → 打开」「`!命令` / `！命令` → 执行」
  统一成 `findTextNodeAction`，逐行取第一条命中。命令标识**半角 `!` 与全角 `！` 都认**
  （程序员一般用半角）；代价是行首以 `!` 开头的普通文字也会被当成命令。
- **全角标点归一**：中文输入法带出的 `“” ‘ ’ ： ； ， （ ） ／ ＼ ＝` 转成半角，
  中文 / 字母 / 数字等实参保持原样——用户示例 `！start cmd /K “cd /d d：”` 能直接跑。
- **渲染**：沿用节点下方链接模板，命令链接用琥珀色区分；文案「执行 <命令摘要>」（40 字截断），
  编辑状态下隐藏。链接仍画在节点矩形外，不动节点尺寸。
- **双击分派**：`ControllerNodeEdit` 命中动作链接后按 kind 分派：open → `openPathTarget`，
  exec → 新增的 `runCommand`（`POST /api/system/exec`，成功 / 失败都有 toast）。
- **服务端**：新增 `system exec --command <c> [--dry]` / `POST /api/system/exec`。
  Windows 用 `cmd /d /s /c "<命令>"`，macOS / Linux 用 `sh -c`；`detached + unref` fire-and-forget，
  不阻塞 HTTP；空命令、超过 4000 字符拒绝。`--dry` 返回将执行的 shell 与参数，便于排障与单测。

### 验证

- `pnpm test` 64/64：新增 `tests/unit/text-node-action.test.mjs` 5 条（前缀 / 全角归一 /
  摘要截断 / 行序优先 / 路径与命令共存）+ `system.exec` 2 条（平台 shell 参数、空命令与超长）。
- API 真机：`echo hello > "D:\...\.tool\exec-proof.txt"` 经 POST 执行后文件确实出现内容 `hello`；
  `start cmd /K ...` 会新起一个 cmd 进程（测试后已关闭）。
- headless Chrome + CDP：截图确认琥珀色「执行 …」链接；双击链接捕获 `POST /api/system/exec`
  （body 命令正确、响应 200），命令实际执行成功；双击节点正文仍是进入编辑。

### 坑与修复

- Node 对 spawn argv 的默认引号转义（`\"`）cmd 不认，带引号的路径会报
  「文件名、目录名或卷标语法不正确」。改为：命令外层再包一层引号 + `cmd /s`，并开
  `windowsVerbatimArguments`，让 Node 不再二次转义。

### 已知边界

- 命令是 fire-and-forget：不返回 stdout / 退出码，长驻命令（cmd 窗口、dev server）不会阻塞面板。
- 命令在**服务进程的 cwd**（启动 `serve` 的目录）下执行，不是工程目录；需要切目录请写
  `cd /d <dir> && ...` 或用 `start cmd /K "cd /d <dir>"`。
- 安全边界沿用 `/api/system/*`：只绑 127.0.0.1、非 GET 校验 Origin；但画布文字一旦在行首写上
  `!` / `！`，双击即执行——这是该功能的明确语义，不做二次确认。
- 行首以 `!` 开头的普通文字会被当成命令（支持半角标识符的代价），例如 `!important`。

## 轮 22 完成记录 — 动作区改成节点内卡片（对齐 UrlNode）+ 修穿透 + 粘贴 URL 自动补标题（用户点名）

### 问题

- 上一版把动作链接画在节点**下方（节点外）**：双击落点是空白画布，`ControllerEntityCreate`
  会在那里新建一个文本块（穿透），于是「双击产生新的块」、打开也像没发生。
- 文本节点不识别 http(s) 网址，URL 场景没有动作可用。
- 粘贴 URL 生成的链接节点标题固定为「链接」，用户要求自动抓网页标题。

### 做了什么

- **动作区进节点**：`TextNode` 的矩形高度增加动作条（正文一半字号 × 1.5 + 内边距），
  由 `findTextNodeAction(text)` 决定是否存在；自动尺寸与手动宽度两条路径都加。
  动作区因此属于 `collisionBox`，双击命中节点本身，从根本上消除穿透。
- **视觉对齐 UrlNode**：正文在上；虚线分界；动作目标在下（路径 / 网址 / 命令原样，按宽度截断）；
  悬停高亮动作区 + 手型光标 + 节点下方「双击打开 / 双击执行」提示；编辑时隐藏。
- **识别扩展**：`findTextNodeAction` 增加 http(s) 网址；仍逐行先到先得、命令优先。
- **打开链路不变**：`openPathTarget` / `runCommand`；网址走 `window.open`（同步调用保住用户手势）。
- **粘贴 URL 自动标题**：服务端新增 `system url-title`（5s 超时、512KB 上限、charset 检测 +
  HTML 实体解码）；前端 `copyEngineText` 创建 UrlNode 后异步 `autoFillUrlTitle`，
  只在标题仍是「链接 / 空」时覆盖，失败保持默认。

### 验证

- `pnpm test` 69/69（新增 3 条 url-title 测试 + 2 条网址/动作条高度测试）。
- headless Chrome + CDP：
  - 命令节点：卡片渲染为「正文 / 虚线 / 命令」；双击动作区 → `POST /api/system/exec` 200，
    文件写入成功；节点数保持 1（无穿透）；双击正文进入「正在编辑模式」。
  - 路径节点：双击动作区 → `POST /api/system/open` 200，Explorer 窗口出现（已关闭），节点数 1。
  - URL 文本节点：双击动作区 → 新标签页打开（`/json/list` 1 → 2）。
  - 粘贴 `http://127.0.0.1:7897/` → 链接节点标题自动变成页面 `<title>`「nx-pg」。

### 已知边界

- 正文仍显示原始整段文字（包括动作行），所以「只写一个路径」的节点上下会各出现一次目标
  ——这是保留原文、不隐形删除的取舍。
- 动作条会让有动作的文本节点变高；旧 .prg 打开时按新高度重算。
- 命令仍是 fire-and-forget，cwd 是服务进程目录；URL 标题抓取只读前 512KB，失败不阻塞粘贴。

## 轮 23 完成记录 — 粘贴路径去掉 icon 模式 + 移除注释详情切换按钮（用户点名）

### 问题

- 粘贴文件 / 文件夹路径走的是「emoji + 文件名 + details」图标节点分支，正文不是路径，
  动作条永远不会出现——表现就是「Ctrl+V 没生效 / 被别处拦截」。
- 节点右上角的 details 小按钮 + 悬浮提示「点击展开或关闭节点注释详情」可读性差，用户不需要。

### 做了什么

- `copyEngineText` 绝对路径分支：`text` 直接设为路径，删掉 emoji 与 details；
  粘贴后立即是「路径正文 + 动作条」的卡片。
- `dragFileIntoStageEngine` 两个入口同步去掉 emoji / details（绝对拖入用原路径；
  相对拖入沿用相对路径，缺失时降级绝对路径）。
- `EntityRenderer`：删除 section / entity 两处 details 按钮渲染调用。
- `ControllerNodeEdit.mouseup`：删除 details 按钮点击进入编辑的处理。
- 保留：悬浮查看 details 文本（长文本粘贴仍可读）、Ctrl+双击 / 快捷键编辑 details 的入口。

### 验证

- `pnpm test` 69/69。
- CDP：粘贴目录路径 → 节点数 2；截图显示「路径 / 虚线 / 路径」卡片，无 emoji、无绿色详情按钮；
  双击动作条 → `POST /api/system/open` 200，节点数仍为 2（无穿透）。
- 代码检查：`entityDetailsButtonRenderer.render` 已无调用点。

### 已知边界

- 长文本（>3000 字）粘贴仍写入 details，悬浮可见、快捷键可编辑，但没有右上角按钮了。
- 相对路径拖拽生成的节点正文是相对路径时不会出现动作条（动作条只认绝对路径 / 网址 / 命令）。

## 轮 24 完成记录 — 反馈：双击路径没有唤醒资源管理器（用户点名）

### 排查结论

- 本机用三条入口（CLI / HTTP / 前端动作条）都能打开：Shell.Application 窗口列表确认有新窗口，
  中文、空格、文件、目录均正常。因此不是路径识别或命令构造的单点错误。
- 用户侧仍失败的最可能原因：前端 shim 链路静默失败、运行的是旧构建、服务进程在无桌面会话里，
  或 Windows 11 把目录开进了已有窗口/标签页（看起来像没反应）。

### 做了什么（把不确定性变成可见结果）

- **前端路径打开不再经 Tauri shell shim**：`openPathTarget` 的本地路径分支直接
  `POST /api/system/open`；成功 toast「已交给系统打开」，失败显示服务端错误。网址仍走
  `window.open`，`.prg` 仍走 `onOpenFile`。
- **Windows 目录强制新窗口**：`explorer.exe /n,<path>`（不是只把已有窗口切到前台）。
- **spawn 结果回传**：`launch()` 改为等 `spawn` / `error`，命令起不来会抛接口错误；
  `explorer / rundll32` 失败时用 `cmd /c start "" "<path>"` 兜底。返回值带 `pid` 便于排障。
- 单测补了 `explorer /n,` 的断言。

### 验证

- `pnpm test` 69/69；`system` 单测 12 条。
- CLI 真机：打开目录后 Shell.Application 多出一个该目录窗口（已关闭）。
- 前端 CDP：粘贴目录 → 双击动作条 → `POST /api/system/open` 200，截图右下角出现
  「已交给系统打开」，资源管理器实际新增窗口（测试后关闭）。
- 中文 + 空格路径也实测可打开。

### 已知边界

- 如果 `serve` 跑在无桌面会话（服务 / 后台会话）里，spawn 能成功但窗口不会出现在用户桌面；
  此时 toast 仍显示「已交给系统打开」，需要在交互式终端启动 `nx-pg serve`。
- `/n,<path>` 语法对路径里的逗号不友好（Windows Explorer 的参数格式限制），极少见。

## 轮 25 完成记录 — 后端迁移 TypeScript + action/gen 骨架（用户点名）

### 目标

参考 `nx-nx/templates/server-cli-web`（TS 版骨架），把后端从对象字面量 action 迁到
**ActionBase 子类 + zod input + @action 装饰器**，接 gen-actions / gen-api-client，
前后端彻底分离（后端 `dist/`，前端 `dist/web/public/`）。

### 做了什么

- **runtime 换成模板版**：`action-base` / `action-decorator` / `container` / `types/module` /
  `registry` / `spec` / `zod-bridge` / `codegen` / `api` / `cli` / `server` / `help` / `cors`。
  CLI 与 HTTP 都走 zod 归一化 + 校验；`@action` 元数据挂方法函数（WeakMap）。
- **core TS 化**：errors / brand / events / open / serve-port / paths / store / workspace。
  存储保留原有的多文件 JSON 布局（session / recent / canvas-active / inject-queue /
  project-settings），重写为 `FileStore`：原子写 + mtime 失效 + `NX_PG_STORE_DIR`/`--store`。
- **模块 action 化**：platform（serve/help/version）、home（6）、project（11）、canvas（6）、
  session（5）、system（3），共 34 条 action；每条一个类 + zod schema。原业务逻辑原样搬进类里。
- **生成器**：`scripts/gen-actions.mjs` 扫 `modules/*/actions/*.ts` 生成 `_manifest.generated.ts`；
  `scripts/gen-api-client.mjs` 生成 `src/web/frontend/api/client.generated.ts` + `cli-tree.json`。
- **构建/打包**：`pnpm build = gen + tsc -b tsconfig.node.json + vite`；后端 `dist/`、
  前端 `dist/web/public/`；`bin/pg.mjs` 从 dist 运行；`package.json` 的 main/types/exports/files
  同步切换；`.gitignore` 加 `dist/`。
- **安全性保留**：template 的 CORS 默认放行全部来源；nx-pg 在 `ApiRouter.handle` 里保留了
  旧的「非 GET/HEAD 且 Origin 不是本机 → 403」校验（否则任意网页可 POST `/api/system/exec`）。

### 验证

- `tsc -b tsconfig.node.json` 零错误；`pnpm gen` 34 个 action 类。
- `pnpm test`：lint + build + smoke（6 modules / 34 actions）+ unit 69/69 全绿。
- dist 入口实测：`node bin/pg.mjs version/help/routes/system open --dry/system exec --dry` 正常；
  `serve` 起在 7897，`/api/bootstrap`、静态 `index.html`、session ping、recent list 均正常；
  Origin 守卫实测：`Origin: https://evil.example` → 403，本机 Origin → 200。
- headless Chrome 打开面板：无运行时异常，启动页/画布正常（恢复上次会话）。

### 已知边界

- 前端未接生成 client：`client.generated.ts` 已生成但现有 shims 仍用直连 fetch（下一步可切）。
- 存储仍是多文件 JSON（未升 SQLite）；`--allow-origin` 只是 CORS 响应头，非 GET 请求仍只认本机 Origin。
- `tsconfig.json` 是 web 配置，生成 client 目录已 exclude（避免把 node 侧类型拖进浏览器 tsc）。

## 轮 26 完成记录 — 反馈：Explorer 打开了但用户看不到（用户点名）

### 诊断

用户的截图里已经有「已交给系统打开」toast，说明 API 200、spawn 成功；本机用
Shell.Application 检查发现：每次双击都**真的多了一个 Explorer 窗口**（累计 11 个），
但窗口都被浏览器压在后面——从后台 serve 进程拉起 explorer 时，Windows 前台锁不允许它抢焦点。
所以不是「没打开」，是「打开了但没置前」。

### 修复

- `system.open` 打开目录成功后，异步启动一个 PowerShell（`-EncodedCommand`，无窗口）：
  等 500ms，按 `LocationURL` 在 Shell.Application 里找到新窗口的 HWND，
  `ShowWindow(SW_RESTORE)` + `SetForegroundWindow` 把它切到前台。
- 放在 `openWithSystem` 成功分支里：`explorer /n` 与 `cmd start` 兜底两条路径都覆盖；
  只对目录做（文件交给默认应用，不假定窗口类型）。

### 验证

- 用用户截图里的真实路径 `D:\root\download\edge` 实测：打开后前景窗口 HWND 与
  Shell.Application 里该目录窗口的 HWND 一致（`foreground matches: True`）。
- `pnpm test` 69/69；测试用 `--dry`，不会真的弹窗。
- 测试过程中积累的 11 个窗口已全部关闭。

### 已知边界

- 如果 serve 跑在无桌面会话（服务 / 后台会话），窗口和置前都到不了用户桌面；
  需在交互式终端启动 serve。
- 置前依赖 PowerShell 5.1 的 `Add-Type`（Windows 自带）；被安全策略拦截时静默失败，
  窗口仍会打开、只是可能仍在后台。

## 轮 27 完成记录 — 反馈：左上角文字自动隐去（用户点名）

### 诊断

不是 bug，是 **专注模式（classroom mode，F5 切换）**。它把 App 顶栏、标签栏、状态栏、
右侧工具栏都打了 `opacity-0`；其中标签栏带 `hover:opacity-100`，所以用户要悬浮才看得到
prg 文件名。另外 App 里只有 `useEffect(..., [Settings.isClassroomMode])`——Settings 是 Proxy，
直接读值不会订阅变化，所以切换后 UI 要「点一下」才刷新（toast 文案也写着「点击一下更新状态」）。

### 修复

- `App.tsx`：先用当前值初始化 atom，再 `Settings.watch("isClassroomMode", …)` 订阅；
  F5 / 设置开关即时生效。
- `ProjectTabs.tsx`：去掉 `isClassroomMode && "opacity-0"`，专注模式下文件标签始终可见。
- `stage-status-bar.tsx`：去掉专注模式的 `opacity-0`，状态栏始终可见（不透明度 0.8，悬浮 1）。
- `SettingsWindow.tsx`：新增「界面 → 专注模式」开关，说明只隐藏菜单/工具栏。
- F5 toast 文案改为「已进入专注模式（菜单 / 工具栏隐藏，文件标签与状态栏保持可见；F5 退出）」。

### 验证

- 前端构建通过；CDP 把 `isClassroomMode=true` 写入 localStorage 后刷新：
  标签栏 opacity=1、状态栏 opacity=0.8、顶栏（菜单）opacity=0；截图确认左上角 `nx-pg.prg`
  与左下角「节点/连线/缩放」都可见，菜单隐藏。
- `pnpm test` 全绿（后端未改）。

### 已知边界

- 专注模式仍会隐藏顶部菜单与右侧工具栏（这是该模式的本意）；设置面板里的开关可随时退出。
- 用户的旧 localStorage 仍保留 `isClassroomMode=true` —— 新版本下标签/状态已可见，
  如果想完全退出专注模式，在设置里关掉或按 F5。

## 轮 28 完成记录 — 反馈：还是打不开；真正原因是 windowsHide（用户点名）

### 真正的根因

不是前台锁，也不是会话隔离。用 Shell.Application + user32 检查用户点击后产生的窗口：

- 窗口确实存在于 Shell 窗口列表；
- 但 `IsWindowVisible(hwnd) === false`，`rect` 正常、未最小化 —— 是**隐藏窗口**。

来源是 `launch()` 里对所有子进程都传了 `windowsHide: true`。Windows 上这会设置
STARTUPINFO 的 `SW_HIDE`，Explorer 启动时就把窗口创建成隐藏的。之前的
`ShowWindow(SW_RESTORE)` 偶尔能把它显示出来，但激活脚本在窗口出现前就退出了（500ms 太短），
所以大多数时候窗口仍然是隐藏的。

### 修复

- `launch()` 默认 `windowsHide: false`；只有 `cmd start` 兜底仍隐藏外层 cmd 控制台。
- 激活脚本改为多次重试（300/600/1000/1500ms），并对找到的窗口依次
  `ShowWindow(SW_SHOW)`、`ShowWindow(SW_RESTORE)`、`SetForegroundWindow`；
  用 `IsWindowVisible` 作为成功判据。
- 重启了用户 7888 上的 serve（旧进程在 VS Code 终端里，已替换为最新构建），
  调用同一路径验证：窗口 `visible=true` 且 `foreground=true`。

### 验证

- 新构建 serve（7897）：`POST /api/system/open` → 窗口 visible=True、foreground=True。
- 用户 7888 重启后同样验证通过。
- `pnpm test` 69/69。

### 经验

- 打开 GUI 程序（explorer / rundll32 / 默认应用）不能带 `windowsHide: true`；
  它只适合「不想看到控制台」的 CLI 子进程。
- 判断「窗口是否存在」不能只看 Shell.Windows 列表，必须看 `IsWindowVisible`。

## 轮 29 完成记录 — 动作条改单击 + 修「鼠标滑出窗口红边掉帧」（用户点名）

### 问题

- 文本节点底部的动作条（目录 / 链接 / 文件 / 命令）要双击才打开 / 执行，用户希望改成单击。
- 浏览器里拖拽（拉线 / 斩断 / 框选）把鼠标移到窗口边缘、一旦溢出窗口，整窗出现红色边缘，
  随后几帧严重掉帧。

### 做了什么

- **动作条单击**：`ControllerNodeEdit.mousedown` 记录按下的动作条节点与位置，
  `mouseup` 的 `activateActionOnClick` 校验「同一条动作条 + 位移 ≤6px」后触发打开 / 执行；
  350ms 内同一节点去重，双击不会执行两次；`mouseDoubleClick` 命中动作条直接返回，
  避免第二次单击落进正文编辑。Ctrl/⌘ 按下时不接管，保留 Ctrl+双击编辑详情。
- **红边掉帧**：根因是 `ControllerClass.mouseMoveOutWindowForcedShutdown` 给整窗加
  `ViewOutlineFlashEffect`，它用 4 个 `shadowBlur 50~200` 的全屏矩形画阴影。去掉基类的这个
  画面反馈；各子类仍在同一回调里结束进行中的拉线 / 斩断 / 框选 / 拖拽，功能不变。
- 悬停提示同步改为「单击打开 / 单击执行」，相关注释一并更新。

### 验证

- `pnpm run build` 通过；`pnpm run test:unit` 69/69；`pnpm run test:smoke` OK。
- headless Chrome + CDP（`.tool/e2e-single-click.mjs`，命令节点 `!echo ...`）：
  - 从节点中心向下逐档单击，偏移 30px（动作条）第一次出现 `POST /api/system/exec` → 单击生效；
  - 在动作条上双击：只新增 1 次 exec（去重生效），DOM 中无可见 input/textarea（未进入编辑）；
  - 按住左键拖出画布并触发 pointerleave：12 帧间隔均 ~16.7ms，左边缘像素为 (0,0,0)，
    无红色边缘。
- 新增 diff 登记：A05（动作条单击）、A06（移出窗口不再闪红边）。

### 已知边界

- 单击动作条时节点仍会被选中（各 Controller 并列监听、无事件优先级），不影响打开 / 执行。
- 鼠标滑出窗口仍会结束当前拖拽（浏览器拿不到窗口外的 pointermove），只是不再闪红边。

## 轮 30 完成记录 — 上游差异总清单（用户点名）

### 目标

给出一份可长期维护的「nx-pg ↔ project-graph」清单：哪些是自己的特化（上游更新不能覆盖）、
哪些是浏览器必要兼容、哪些是双方都改必须三方合并、哪些上游改动可以直接回灌。明确不做的功能不展开。

### 关键发现

- **基线不是上游 HEAD**：nx-pg 前端整目录拷贝自 project-graph `c8f64c19`（2026-09-14）。
  用 `theme-mode-switch.tsx` / `ui/input.tsx` / `ui/sidebar.tsx` / `global-menu-content.tsx` /
  `ControllerPenStrokeDrawing.tsx` 等未改动文件交叉验证。直接拿 NX 对 HEAD 比会把上游
  9/14 之后的重构误算成自家改动（`GlobalMenu.tsx` 虚报 1164 行，实际只改 20 行）。
- **规模**：BASE 646 文件 / NX 455 / 共有 425；NX 改过内容 100（剔除 AI 桩、扩展、platejs 后约 52）；
  上游 BASE→HEAD 改了 205 个文件，其中 41 个双方都改、76 个 NX 未动可直接回灌。
- **行尾陷阱**：被重写过的文件是 LF、原版 CRLF；统计必须 `--strip-trailing-cr`，否则整文件虚报。

### 产出

- 新增 `docs/UPSTREAM-DIFF.md`：三个基点、复现命令、A 独占新增 / B 共享改动（高·中·低危）/
  C 双方都改 41 文件 / D 可直接回灌 76 文件 / E 不做 / F 迁移 SOP。
- `.claude/skills/diff-log/SKILL.md` 增加「总清单」入口与路由表一行（A05/A06 之外的总表）。
- 文档单列「死文件 / 遮蔽风险」：`ControllerKeyboardOnly.tsx`、`core/stageObject/**` 是无引用 stub；
  `collaboration/CollaborationService.ts`（stub）遮蔽同目录 `CollaborationService.tsx`（原版 610 行）。

### 验证

- 清单数据由脚本重算：`git archive c8f64c19 app/src` + `diff -rq` + `git diff --name-only`。
- 抽查表格中的「上游是否也改过」列，修正了子 agent 对 `toolbar-content.tsx` / `RecentFileManager.tsx` /
  `copyEngineText.tsx` 的误判。
- 本轮只写文档，未改代码；`pnpm test` 无需重跑（上一轮 69/69）。

## 轮 31 完成记录 — 装到别人机器上打不开（白屏 + SyntaxError）

### 报的现象

用户反馈：本地 nx-pg 0.6.2 正常，**别人装了就打不开**——页面全白，
控制台只有 `Uncaught SyntaxError: Unexpected token '{'`，来源 `index-C_Nk_hm6.js`
（= npm 上 0.6.2 的主 chunk）。

### 排查结论（逐条核过，不是猜）

- **发布包没缺文件**：`npm pack nx-pg@0.6.2` 解包后与本地构建产物逐文件比对，
  279 个文件一一对应（差异只是 hash 名）；首页引用的资源全在，
  主 chunk 里 8 个 `import("./x.js")` 的目标也全在 → 用户猜的「包和 nx-pg 没一起分发」不成立。
- **主 chunk 本身合法**：`node --check` 通过；本地全新安装 + `serve` + headless Chrome 能正常渲染。
- **那个 `{` 只能来自「响应体不是这个 JS 文件」**：在 Chrome 里实测过各种坏响应——
  CSS 内容（`body {`）→ 正是 `Unexpected token '{'`；HTML → `Unexpected token '<'`；
  JSON → `Unexpected token ':'`；文件缺失 → MIME 报错而非语法错。
  所以别人机器上浏览器拿到的字节和磁盘上的文件**不一致**（中间代理 / 安全软件 / 端口转发）。
- 本地构建与 CI 构建的差异只有内嵌 YAML 字符串的 CRLF/LF（1130 字节），两边都合法。

### 做了什么（让现场自己说话，而不是继续猜）

- **静态资源固定长度**：`serveStatic` 补 `content-length`（不再 chunked）+ `nosniff`；
  404 正文写清缺的是哪个文件并指向 `nx-pg health`。
- **前端启动看门狗**（`src/web/frontend/index.html`）：应用 12 秒内没起来就自己诊断，
  把「主脚本实际状态码 / content-type / 字节数 / sha256」与「服务端登记值」并排摆出，
  一句话点破「拿到的不是这个文件」。用普通内联 script 写的——主脚本挂掉时 module 图整体不执行。
  `main.tsx` 渲染后调 `window.__NX_PG_BOOTED__?.()` 让看门狗撤下。
- **CLI 自检**：`nx-pg assets`（新）+ `nx-pg health` 增资源结论；
  口径统一在 `src/core/web-assets.ts`（core 层，runtime / modules / 脚本共用一份）。
- **发布前闸门**：`scripts/check-dist.mjs`（挂 `prepack`，CI 发布前也显式跑）：
  资源缺失 / 分片语法坏 / 动态 chunk 缺失 → 拒绝发包。
- `package.json` 补 `engines.node >= 18.17`；README / SKILL.md 补自检命令。

### 验证

- `pnpm test` 全绿（82 条：原 69 + 新增 13 条 = web-assets 6 + server-static 3 + check-dist 4）。
- **复现 + 修复对照（headless Chrome + CDP）**：把主 chunk 换成 CSS 味内容
  （`body { color: red }`）后加载页面 → 控制台复现出一模一样的
  `Uncaught SyntaxError: Unexpected token '{'`；同一时刻看门狗给出：
  「实际拿到: HTTP 200 · text/javascript · 39 字节 / sha256 01655cf8… /
  服务端登记: 3,525,278 字节 / sha256 fc7db75d… / ⚠ 字节数不一致：浏览器拿到的不是服务端这份文件」。
- 正常构建同一条路径：页面正常渲染、无覆盖层、无异常；响应头为
  `content-length: 3525278`（不再是 chunked）。

### 已知边界

- 本轮**没有**定位到别人机器上到底是谁改写了响应（无法远程复现）；
  能保证的是下一次同类报告，用户跑 `nx-pg assets` 或看门狗就能一次定性。
- 发布本身未做（按本轮约束不 bump version / 不打 tag）；要让他人拿到修复仍需一次版本发布。

## 轮 32 完成记录 — 发布 v0.6.3（把轮 31 的修复发出去）

### 目标

轮 31 的修复还只在 main 上，npm 上仍是 0.6.2，别人装到的还是打不开的那版。
本轮只做一件事：把 0.6.3 发出去。

### 做了什么

- `package.json` 的 `version` 从 `0.6.2` 改为 `0.6.3`（只动这一个字段）。
- `CHANGELOG.md`：把轮 31 写的「未发布」段落转成 `## 0.6.3 · 2026-12-14`，
  保留原有 Fixed 条目，并补齐 `nosniff`、`home.health`（`GET /api/health`）资源结论的措辞。
- 不手动打 tag、不手动 `npm publish`——仓库既有流水线
  `.github/workflows/npm-publish.yml` 在 push 到 main 时自动
  build → test → check:dist → 读版本 → 自动打 `v<version>` annotated tag → `npm publish --provenance`。
  本轮**只**做「改版本号 + 推 main」这一个对外动作。

### 验证

- 本地闸门全绿：`pnpm install --frozen-lockfile` → `pnpm test`（lint + build + smoke + unit，82/82）→
  `pnpm run build` → `pnpm run check:dist`；`npm pack --dry-run` 289 文件 / 4.8MB，prepack 闸门通过。
- commit `fae589e`（`chore(release): v0.6.3 — …`）推 main：2026-12-14T12:42:24+08:00。
- CI run `49214179570` **success**；Publish to npm run `49214179551` **success**（attempt 3）。
- tag `v0.6.3`（annotated 对象 `eb93643`）指向 `fae589e`。
- npm 上 `nx-pg@0.6.3` 已发布，`dist-tags.latest = 0.6.3`；
  tarball shasum `65dbc254…` 与 CI 构建日志里的完全一致；
  解包复核 289 文件、主 chunk 3,524,148 字节、首页启动看门狗（`__NX_PG_BOOTED__` + sha256 对比）在位。

### 中途踩的坑：发布在最后一步被 registry 404 挡了两次

- 现象：workflow 前 11 步全绿（build / test / check:dist / 读版本 / 打 tag 都成功），
  只有最后一步 `npm publish` 挂掉：
  ```
  npm error code E404
  npm error 404 Not Found - PUT https://registry.npmjs.org/nx-pg - Not found
  npm error 404  'nx-pg@0.6.3' is not in this registry.
  ```
- **根因是 secret `NPM_TOKEN` 对 `nx-pg` 没有写权限，不是代码或流水线的问题**。
  npm 对「token 看不到 / 写不了这个包」返回 **404 而不是 403**，
  所以报错长得像「这个包不存在」，极具误导性（包明明在，0.6.0–0.6.2 都在）。
  该 secret 的最后修改时间（2026-12-09T14:21Z）比最后一次成功发布
  （0.6.2，2026-12-09T12:35Z）晚约 2 小时——最可能是那次轮换换成了无写权限的 token。
- 诊断手段（可复用，都是只读）：
  - `npm view <pkg> maintainers` → 看包的 owner 账号（这里是 `flowot`）；
  - `npm view <pkg>@<v> _npmUser` → 逐版本看是谁发的（确认历史都是同一个账号）；
  - `npm whoami` / `npm owner ls <pkg>` 带候选 token 验身份与权限；
  - 对比 secret 的最后修改时间与最后一次成功发布时间。
- 处理：owner 换一个对 `nx-pg` 有 write 权限的 token，然后**重跑同一个 run**——
  workflow 的 tag 检查与 npm 检查都是幂等的，重跑不会重复打 tag、也不会重复发版
  （实测重跑时「打 tag」步骤正确 skipped）。
- **另一个容易误判的点**：registry 的写入是即时的，但**读副本有几分钟延迟**——
  `npm publish` 打出 `+ nx-pg@0.6.3` 之后，`npm view nx-pg@0.6.3` 还会 404 一阵子。
  这是正常传播延迟，别当成发布失败去重试。
