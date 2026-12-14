# nx-pg

本机工具：CLI 与 Web 面板同源——`npx nx-pg` 起本地画布编辑（127.0.0.1），所有操作都有等价 CLI 命令。

## 快速开始

```bash
# 安装（一次性）
pnpm install

# 跑起来（自动打开浏览器）
pnpm start

# 或仅 dev（vite HMR + 后端并发）
pnpm run dev
```

启动后浏览器打开 `http://127.0.0.1:7888/`。详情、目录结构、设计意图见仓库内 `PROGRESS.md`（项目随迁移进度持续更新）；与上游 project-graph 的差异与更新迁移方式见 `docs/UPSTREAM-DIFF.md`。

## 开发（TypeScript 后端）

后端源码在 `src/{core,modules,runtime}`，全部是 `.ts`。每条 action 是
`ActionBase` 子类 + zod input，用 `@action({ id, cli, http, input })` 一处声明；
CLI 命令表、HTTP 路由表与前端 typed client 都由这一份声明派生。

```bash
pnpm gen      # 扫描 modules/*/actions/，生成 action 清单与前端 typed client
pnpm build    # gen + tsc（dist/）+ vite（dist/web/public）
pnpm dev      # tsx 直跑后端源码 + vite，改码即生效
pnpm test     # lint + build + smoke + unit
```

- 构建产物：`dist/`（Node 后端）与 `dist/web/public/`（前端）；`bin/pg.mjs` 从 `dist` 运行。
- 存储仍是多文件 JSON（`NX_PG_STORE_DIR` 默认仓库根 `.nx-pg-store/`），
  CLI 与 server 共享同一份目录；`--store` 可临时覆盖。

## 命令

```bash
nx-pg serve [--port <port>] [--no-open]   # 启动本地服务（默认 7888，自动开浏览器）
nx-pg project fs read --path <p>         # 读文件（base64 输出）
nx-pg project fs write --path <p> --b64 <data>  # 写文件
nx-pg recent list                        # 最近打开文件（面板使用自动同步进来）
nx-pg session state                      # 当前哪个页面持有编辑权 + 在线页面数
nx-pg session ping --client <id>         # 页面心跳（首次 ping 的页面接管编辑权）
nx-pg session restore get                # 上次会话（已过滤不存在的文件）
nx-pg system open --path <p> [--dry]     # 用系统默认程序打开本地文件/目录（目录 → 文件管理器）
nx-pg system exec --command <c> [--dry]  # 在本机 shell 执行命令（Windows: cmd /d /s /c）
nx-pg system url-title --url <u>          # 抓网页标题（粘贴 URL 自动补标题用）
nx-pg canvas dag <text|--file f> [--dir lr|tb]  # md 多级列表 → 排版好的树 .prg
nx-pg canvas export --file x.prg [--format md|json]  # .prg → 结构化输出（md 可再导回）
nx-pg canvas active                      # 面板当前激活的 prg
nx-pg health                             # 自检：存储 / 命令表 / 面板静态资源是否齐全
nx-pg assets                             # 面板资源清单与指纹（主脚本字节数 + sha256）
nx-pg help                                # 完整命令表
```

## 面板打不开时先跑这两条

装完打不开、页面全白、控制台只有一句 `Uncaught SyntaxError: Unexpected token '{'`
（来源 `index-*.js`）——这是**资源没对上**，不是画布逻辑坏了：

```bash
nx-pg health    # 面板资源齐全 → ok；不齐会直接列出缺哪个文件
nx-pg assets    # 主脚本的字节数 + sha256：拿它和浏览器实际下载到的字节比对
```

- 资源不齐 → 安装包不完整，重装（`npm i -g nx-pg@latest`）；
- 资源齐全但浏览器仍报 SyntaxError → 面板首页的启动看门狗会直接对比
  「实际拿到的字节」和「服务端登记的字节」并给出结论，
  典型是中间代理 / 安全软件把响应改写了（关掉代理或杀软再试）。

## 启动页与单标签页

打开面板先看到**启动页**（历史打开的文件 + 新建画布 + 设置），不再自动造一张空草稿。
设置里可以开关「重启后恢复上次打开的文件」——关了之后每次启动都停在启动页。

「打开文件」（启动页按钮 / 菜单 / Ctrl+O）弹出的是**工作区 prg 列表**：可直接点开；
列表最后一行的「从本地文件打开…」会唤起系统文件选择器，选中的 .prg 复制一份进工作区再打开
（原文件不受影响）。

同一时间只允许**一个标签页**编辑：新开的页面或刷新会让旧页面失效，旧页面显示「该页面已失效」
并停止编辑与自动保存。这样两个 tab 不会各自保存、互相覆盖。想换回来就刷新那个页面。

自动保存（设置 → 保存）只对已保存到工作目录的文件生效；草稿需要先保存一次才有落盘路径。

## 路径 / 网址 / 命令动作条

文本节点里某一行是**本地绝对路径**、**http(s) 网址**，或以 `!` / `！` 开头的命令时，
节点底部会出现一条动作区，视觉与 project-graph 的链接节点一致：**正文在上、中间虚线、
目标在下**。动作区是节点矩形的一部分：

- 双击动作区 → 路径交给系统默认程序 / 文件管理器，网址用浏览器打开，命令由本机服务用系统
  shell 执行（Windows `cmd /d /s /c`，macOS / Linux `sh -c`）。
- 双击正文 → 仍然是进入编辑。
- 动作区在节点内部，双击它不会穿透到空白画布上新建节点。

中文输入法带出的全角标点（`“” ： ； ，` 等）在命令里会自动转成半角。
注意：**行首以 `!` 开头的普通文字也会被当成命令**，不想执行就别让它出现在行首。

粘贴网页链接会创建链接节点，并自动抓取网页 `<title>` 作为标题（失败时保持默认「链接」）。
粘贴文件 / 文件夹路径会直接生成上面这种路径节点（以路径为正文），不再包成 emoji 图标 + 注释详情；
节点右上角的「展开 / 关闭注释详情」按钮也已移除。

命令型入口：`nx-pg system open --path "D:/x/y.pdf"`、
`nx-pg system exec --command 'start cmd /K "cd /d d:"'`、
`nx-pg system url-title --url "https://example.com"`；前两个支持 `--dry` 只查看将执行什么。

端口被占时 `serve` 先认领：端口上跑的就是本项目的面板 → 直接把它指到浏览器（不重复启动）；被别的服务占了 → 顺延到下一个空闲端口再开自己的面板。想全局关掉自动开浏览器，设 `NX_SERVE_NO_OPEN=1`（所有 nx-xx 项目通用）；`--no-open` 只关这一次。

## AI 人机协作（canvas）

让 AI 把一棵树放到画布上，人点开即见：

```bash
nx-pg canvas dag --file plan.md          # md 标题/列表嵌套 → 左右树
nx-pg canvas dag --file plan.md --dir tb # 上下树
# 输出: 已生成 ~/.nx-pg/workspace/plan.prg（N 节点 / M 连线）
#       打开: http://127.0.0.1:7888/?open=plan.prg
```

- 层级：`#` 标题 + `-`/`1.` 多级列表（缩进成树）；正文行归最近节点；checkbox 自动剥离
- **多块 dag**：`---` 分隔行切块，各块独立成树并排摆放；单行块 = 独立节点
- **追加式**：每次生成新文件，绝不改既有文件；布局自动排版不重叠
- **反向读取**：`canvas export --format md` 把画布导出为同构 md（改完可再导回）；`--format json` 给全量节点/连线
- **上下文对齐**：`canvas active` 看人正在看的文件、`recent list` 看最近文件（面板操作自动上报）

每条命令都对应一个 HTTP 路由（`/api/...`），agent 与面板走的是同一套业务。

## 系统要求

- Node.js ≥ 18（Vite 6 + ESM-only）
- Windows / macOS / Linux（跨平台已实测）

## 许可

MIT

## 来源

本仓库由 [project-graph](https://github.com/graphif/project-graph) 平移而来——把 Tauri 桌面画布应用改造为 Node 全栈 + Web 浏览器端的个人本地工具。Web 端唯一新增的交互是**手柄 Gamepad API**（左摇杆平移 + gamepadDeadzone 死区）；其它全部沿用原 project-graph 的 Canvas 2D 舞台、18 个鼠标控制器、快捷键系统（4538 行 shortcutKeysRegister）与 .prg 文件格式（zip.js + msgpack）。

## 已知边界

- AI / MCP / OCR / 全局快捷键 / 协作托管 / 账号 / 云同步 / 自动更新 / Tauri 桌面壳——全部**未迁移**（按需求排除）
- 移动端 Safari / 低端浏览器可能存在 Canvas 渲染兼容性差异
