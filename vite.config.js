import path from 'node:path';
import { readFileSync } from 'node:fs';
import tailwindcss from '@tailwindcss/vite';
import ViteYaml from '@modyfi/vite-plugin-yaml';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// 前端源码根下的文件会被暴露成 URL：src/web/frontend/api/client.js → /api/client.js。
// 而 /api 又是后端接口前缀，于是前端自己的模块请求会被代理吞掉——
// 浏览器拿到一坨 JSON、import 失败、整页白屏。
//
// 这是 Vite root 与服务端前缀的天然冲突：靠「目录别叫 api」这种约定防不住，
// 新增一个同名目录就会重现。所以按「是不是前端资源」决定走不走代理。
//
// ⚠️ 这段逻辑是骨架的一部分，别删也别改语义——它被单测钉着，
//    改坏的话 dev 模式会整页白屏，而且只在特定路径上出现，很难查。
const FRONTEND_ASSET = /\.(jsx?|mjs|cjs|tsx?|css|map|svg|png|jpe?g|webp|ico|woff2?)$/i;

export function shouldServeLocally(url) {
  const path = String(url || '').split('?')[0];
  return FRONTEND_ASSET.test(path) ? path : undefined; // 真值 = 交回 Vite
}

export default defineConfig({
  root: 'src/web/frontend',
  // 版本号注入：shim 的 getVersion 读它（原 Tauri 版本来自 app 包元信息，浏览器里没有）。
  // 不注入时页面上会显示字面量 `__APP_VERSION__`，启动页右下角的版本标签直接露出来。
  define: {
    __APP_VERSION__: JSON.stringify(
      JSON.parse(readFileSync(path.resolve(__dirname, 'package.json'), 'utf8')).version,
    ),
  },
  // 序列化契约需要真实类名：@graphif/serializer 按 constructor.name 注册/查找类，
  // minify 压缩类名（实测 TextNode→Le）会让 .prg 既打不开也不可移植。
  // 本地插件替代 unplugin-original-class-name（后者对 `class extends X<...>` 泛型
  // 表达式会误注入到类型参数里导致构建炸，且 enforce:pre 下才拿得到原始 TSX）。
  // 只处理有名字的 `class Name`——匿名类 constructor.name 本来就取不到，无需注入。
  plugins: [
    {
      name: 'nx-pg-original-class-name',
      enforce: 'pre',
      transform(code, id) {
        if (!/\.[jt]sx?$/.test(id) || id.includes('node_modules')) return null;
        const re = /(^|[\s;}])class\s+([A-Za-z_$][\w$]*)\s*( extends\s[^{;]+)?\s*\{/g;
        let out = code;
        let touched = false;
        for (const m of [...code.matchAll(re)].reverse()) {
          const name = m[2];
          const insertAt = m.index + m[0].length; // m[0] 以 '{' 结尾 → 此处即 body 开头
          // 已有 className 的类跳过（@graphif 包自带）
          const tail = out.slice(insertAt, insertAt + 120);
          if (/static\s+className\s*=/.test(tail)) continue;
          out = out.slice(0, insertAt) + ` static className = ${JSON.stringify(name)};` + out.slice(insertAt);
          touched = true;
        }
        if (!touched) return null;
        return { code: out, map: null };
      },
    },
    tailwindcss(),
    ViteYaml(),
    react(),
  ],
  resolve: {
    alias: {
      // 迁移的 project-graph 源码全部用 @/ 前缀互相引用，alias 保持原路径零改动
      '@': path.resolve(__dirname, 'src/web/frontend/app/src'),
      // Tauri API → 浏览器 shim（fs 走 server、dialog 走 File System Access、剪贴板走 navigator.clipboard…）
      '@tauri-apps/api/core': path.resolve(__dirname, 'src/web/frontend/app/shims/api-core.ts'),
      '@tauri-apps/api/path': path.resolve(__dirname, 'src/web/frontend/app/shims/api-core.ts'),
      '@tauri-apps/api/window': path.resolve(__dirname, 'src/web/frontend/app/shims/api-core.ts'),
      '@tauri-apps/api/app': path.resolve(__dirname, 'src/web/frontend/app/shims/api-core.ts'),
      '@tauri-apps/api/event': path.resolve(__dirname, 'src/web/frontend/app/shims/api-core.ts'),
      '@tauri-apps/api/image': path.resolve(__dirname, 'src/web/frontend/app/shims/api-core.ts'),
      '@tauri-apps/api/dpi': path.resolve(__dirname, 'src/web/frontend/app/shims/api-core.ts'),
      '@tauri-apps/plugin-fs': path.resolve(__dirname, 'src/web/frontend/app/shims/plugin-fs.ts'),
      '@tauri-apps/plugin-dialog': path.resolve(__dirname, 'src/web/frontend/app/shims/plugin-dialog.ts'),
      '@tauri-apps/plugin-clipboard-manager': path.resolve(__dirname, 'src/web/frontend/app/shims/plugin-clipboard-manager.ts'),
      '@tauri-apps/plugin-store': path.resolve(__dirname, 'src/web/frontend/app/shims/plugin-store.ts'),
      '@tauri-apps/plugin-os': path.resolve(__dirname, 'src/web/frontend/app/shims/plugin-os.ts'),
      '@tauri-apps/plugin-shell': path.resolve(__dirname, 'src/web/frontend/app/shims/plugin-shell.ts'),
      '@tauri-apps/plugin-http': path.resolve(__dirname, 'src/web/frontend/app/shims/plugin-http.ts'),
      '@tauri-apps/plugin-cli': path.resolve(__dirname, 'src/web/frontend/app/shims/plugin-cli.ts'),
      '@tauri-apps/plugin-global-shortcut': path.resolve(__dirname, 'src/web/frontend/app/shims/plugin-global-shortcut.ts'),
      '@tauri-apps/plugin-updater': path.resolve(__dirname, 'src/web/frontend/app/shims/plugin-updater.ts'),
      '@tauri-apps/plugin-deep-link': path.resolve(__dirname, 'src/web/frontend/app/shims/plugin-deep-link.ts'),
      '@tauri-apps/plugin-window-state': path.resolve(__dirname, 'src/web/frontend/app/shims/plugin-window-state.ts'),
      // unplugin-original-class-name 的替代：web 版不混淆，直接读 constructor.name
      'virtual:original-class-name': path.resolve(__dirname, 'src/web/frontend/app/src/virtual/original-class-name.ts'),
      // nx-pg 不安装 tauri 专属插件；指向浏览器 stub（cpuInfo 来自 navigator.hardwareConcurrency）
      'tauri-plugin-system-info-api': path.resolve(__dirname, 'src/web/frontend/app/shims/tauri-plugin-system-info-api.ts'),
      // lucide-react 用真包（lucide-react@0.545 + react 19.3 实测 SSR/构建均正常）。
      // 轮 4 曾把它整体 alias 到 lucide-stub.tsx，记录的原因是「forwardRef is not a function」——
      // 轮 13 复核：React 19.3 的 forwardRef 仍是函数，lucide 的 peerDependencies 也写着 ^19.0.0，
      // 实测 10 个图标 SSR 渲染出 10 种不同 path。该别名已移除。
      // react-i18next 占位：详见 src/web/frontend/app/src/react-i18next-stub.ts
      'react-i18next': path.resolve(__dirname, 'src/web/frontend/app/src/react-i18next-stub.ts'),
      // platejs 已被项目代码 import type { Value } 等；指向最薄的 stub（带 /react 子路径）
      'platejs$': path.resolve(__dirname, 'src/web/frontend/app/src/platejs-shim/index.ts'),
      'platejs/react': path.resolve(__dirname, 'src/web/frontend/app/src/platejs-shim/react.ts'),
    },
  },
  build: {
    outDir: '../../../dist/web/public',
    emptyOutDir: true,
    chunkSizeWarningLimit: 4096,
    target: 'es2022',
    sourcemap: true,
    // 序列化契约依赖类名：@graphif/serializer 的 classes 表按 constructor.name 注册，
    // .prg 里的实体记的是这个名字。minify 默认压缩类名（实测 TextNode→Le），
    // 存档既打不开（找不到类）也不可移植（换个构建版本名字就变）。keepNames 保住原名。
    esbuildOptions: { keepNames: true },
    rollupOptions: {
      // 不 external 任何 npm 依赖——浏览器运行时 import 必须能被解析。
      // 真正不需要的依赖（被 stub 替换或不在主路径）通过移除 import 路径来排除。
      // 之前用 external 让 bundle 留下裸 import "package" 语句，运行时 Failed to resolve，已删。
      external: [],
    },
  },
  server: {
    port: 7885,
    proxy: {
      '/api': {
        target: `http://127.0.0.1:${Number(process.env.NX_PG_PORT) || 7888}`,
        bypass: (req) => shouldServeLocally(req.url),
      },
    },
  },
});
