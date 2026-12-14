// nx-pg web 版入口：从 project-graph main.tsx 精简而来。
// 砍掉：CLI 模式、桌面验收、auth、deep-link、vconsole、Tauri 窗口显示、启动文件恢复（改 server 最近文件）。
// 保留：i18n、各 Manager init、App 渲染。

// 最早阶段：屏蔽浏览器前进/后退/右键手势（必须在 App.tsx 之前装上，
// 否则 App 内的事件监听虽捕获但浏览器已先完成默认行为——例如右键菜单无法 preventDefault）
import "@/core/environment/browserGestureGuard";

import { Toaster } from "@/components/ui/sonner";
import { MouseLocation } from "@/core/service/controlService/MouseLocation";
import { RecentFileManager } from "@/core/service/dataFileService/RecentFileManager";
import { ColorManager } from "@/core/service/feedbackService/ColorManager";
import { QuickSettingsManager } from "@/core/service/QuickSettingsManager";
import { Settings } from "@/core/service/Settings";
import { EdgeCollisionBoxGetter } from "@/core/stage/stageObject/association/EdgeCollisionBoxGetter";
import { store } from "@/state";
import i18next from "i18next";
import { Provider } from "jotai";
import { createRoot } from "react-dom/client";
import { ErrorBoundary } from "react-error-boundary";
import { initReactI18next } from "react-i18next";
import type { ReactNode } from "react";
import App from "./App";
import "./css/index.css";
import Fallback from "./Fallback";

const el = document.getElementById("root")!;

/** 分阶段心跳：headless 下若某阶段卡住，server 日志里能看到停在哪儿 */
function beat(stage: string, extra: Record<string, string> = {}) {
  const q = new URLSearchParams({ stage, ...extra });
  fetch(`/api/health?${q}`).catch(() => {});
}

// 未捕获异常 / Promise 拒绝也上报 —— 否则 headless 里页面白屏时无从定位
window.addEventListener("error", (e) => {
  beat("window-error", { msg: String(e.message).slice(0, 150) });
});
window.addEventListener("unhandledrejection", (e) => {
  beat("unhandled", { msg: String((e.reason as Error)?.message ?? e.reason).slice(0, 150) });
});

(async () => {
  try {
    beat("boot");
    await Promise.all([RecentFileManager.init(), ColorManager.init(), QuickSettingsManager.init()]);
    beat("managers");
    await Promise.all([loadLanguageFiles(), loadSyncModules()]);
    beat("i18n");

    // 渲染应用（flushSync 强制同步提交，保证后续 DOM 检查有效）
    const root = createRoot(el);
    // ?minimal=1：二分定位渲染死循环 —— 只渲染最小树
    // ?app=<sub>：渲染 App 的单个子树（GlobalMenu / DockedArea / CommandPalette / overlays）
    const params = new URLSearchParams(location.search);
    const minimal = params.has("minimal");
    const appSub = params.get("app");
    let tree: ReactNode;
    if (minimal) {
      tree = <div id="minimal-ok">minimal-ok</div>;
    } else if (appSub === "GlobalMenu") {
      const { GlobalMenu } = await import("@/core/service/GlobalMenu");
      tree = <GlobalMenu />;
    } else if (appSub === "DockedArea") {
      const { default: DockedArea } = await import("./components/docked-area");
      tree = <DockedArea onTabClick={() => {}} onTabClose={() => {}} isClassroomMode={false} />;
    } else if (appSub === "CommandPalette") {
      const { default: CommandPalette } = await import("./CommandPalette");
      tree = <CommandPalette zoomStyle={undefined} />;
    } else if (appSub === "Overlays") {
      const { default: RenderOverlays } = await import("./components/overlay-host");
      tree = <RenderOverlays />;
    } else {
      tree = <App />;
    }
    root.render(
      <Provider store={store}>
        <Toaster richColors visibleToasts={5} expand />
        <ErrorBoundary FallbackComponent={Fallback}>{tree}</ErrorBoundary>
      </Provider>,
    );
    beat("render-start", { minimal: String(minimal), app: appSub ?? "full" });
    // 通知启动看门狗：应用已渲染，白屏诊断可以撤了（脚本在 index.html 里）。
    // 主脚本自己解析失败时这段代码根本不会执行——那正是看门狗存在的意义。
    (window as unknown as { __NX_PG_BOOTED__?: () => void }).__NX_PG_BOOTED__?.();
    await new Promise<void>((r) => setTimeout(r, 300));
    beat("rendered", { html: String(el.innerHTML.length) });

    // nx-pg：不再启动即建草稿。空画布由启动页的「新建画布」按钮创建，
    // 用户先看到的是历史文件列表（见 components/startup-panel.tsx）。
    //
    // 启动顺序有讲究：
    //   1. 先起页面租约（/api/session/ping）——越早接管越早发现「另有页面在编辑」
    //   2. 再按偏好恢复上次会话（restore get → onOpenFile），恢复期间 App 显示过渡页
    //   3. 最后置 bootReady —— 没有工程时 App 才显示启动页，避免恢复时闪一下
    const search = new URLSearchParams(location.search);
    const openTarget = search.get("open");

    const { SessionLease } = await import("@/core/service/SessionLease");
    SessionLease.start();

    const { SessionRestore, bootReadyAtom, restoreInProgressAtom } = await import("@/core/service/SessionRestore");
    // 上报在恢复完成后再开：否则首帧的空 tab 快照会把「上次会话」清空。
    SessionRestore.start();
    store.set(bootReadyAtom, false);

    if (!openTarget && Settings.restoreLastSession) {
      store.set(restoreInProgressAtom, true);
      try {
        await SessionRestore.restoreLastSession();
      } catch (e) {
        console.warn("[nx-pg] 恢复上次会话失败", e);
      } finally {
        store.set(restoreInProgressAtom, false);
      }
    }

    // ?open=<workspace 相对路径>：CLI 生成 .prg 后打印的直达链接
    // （nx-pg canvas dag → 输出 URL → 点开即见排版好的树）。显式参数，不传不影响正常启动。
    // 放在 restore 之后、bootReady 之前：带着 ?open= 时不恢复上次会话（显式意图优先），
    // 等目标文件打开完再显示界面，避免先闪一下启动页。
    if (openTarget) {
      try {
        const { onOpenFile } = await import("@/core/service/GlobalMenu");
        const { URI } = await import("vscode-uri");
        const res = await fetch("/api/project/workspace");
        const body = (await res.json().catch(() => null)) as { data?: { path?: string } } | null;
        const workspace = (body?.data?.path ?? "").replace(/[\\/]+$/, "");
        const abs = workspace + "/" + decodeURIComponent(openTarget);
        beat("open-param", { target: abs.slice(-40) });
        await onOpenFile(URI.file(abs), "cli-open");
      } catch (e) {
        beat("open-param-fail", { err: String((e as Error)?.message ?? e).slice(0, 120) });
        console.error("[nx-pg] ?open= 打开失败", e);
      }
    }

    // 启动流程走完：此时 tabs 是真实状态（恢复的文件 / ?open= 的目标 / 空），
    // 上报一次现场，并放开启动页。
    SessionRestore.reportNow();
    store.set(bootReadyAtom, true);

    await new Promise<void>((r) => setTimeout(r, 600));
    beat("settled", {
      canvas: String(document.querySelectorAll("canvas").length),
      html: String(el.innerHTML.length),
      body: String(document.body.innerHTML.length),
    });

    // 手柄支持（nx-pg 新开发：原项目只有设置残骸）——rAF 轮询，无手柄时零成本
    const { GamepadService } = await import("@/core/service/controlService/GamepadService");
    GamepadService.start();

    // 激活文件上报（CLI 侧 `canvas active` 的数据源；fire-and-forget，失败静默）
    const { CanvasActiveReporter } = await import("@/core/service/CanvasActiveReporter");
    CanvasActiveReporter.start();

    // canvas 注入轮询（CLI `canvas inject` → 注入当前画布；2s 拉取，页面隐藏时暂停）
    const { CanvasInjectPoller } = await import("@/core/service/CanvasInjectPoller");
    CanvasInjectPoller.start();

    // ?selftest=1：交互管线自测（合成 pointer/wheel/keyboard 事件驱动 Controller 全链路）
    if (new URLSearchParams(location.search).has("selftest")) {
      const { runSelfTest } = await import("./selftest");
      await runSelfTest();
    }
  } catch (error) {
    beat("failed", { err: String((error as Error)?.message ?? error).slice(0, 120) });
    console.error("[nx-pg] 启动失败", error);
    throw error;
  }
})();

/** 加载同步初始化的模块 */
async function loadSyncModules() {
  EdgeCollisionBoxGetter.init();
  MouseLocation.init();
}

/** 加载语言文件 */
async function loadLanguageFiles() {
  i18next.use(initReactI18next).init({
    lng: Settings.language,
    debug: false,
    defaultNS: "",
    fallbackLng: false,
    saveMissing: false,
    resources: {
      en: await import("./locales/en.yml").then((m) => m.default),
      zh_CN: await import("./locales/zh_CN.yml").then((m) => m.default),
    },
  });
}
