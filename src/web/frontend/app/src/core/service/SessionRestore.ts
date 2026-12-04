// 会话恢复（web 特有）：把「当前开着的文件」同步给服务端，下次启动按偏好复原。
//
// 与 RecentFileManager 的区别：那个是历史（打开过就记，永不消失），
// 这个是现场（当前 tab 上有哪些文件、哪个是激活的）。恢复要用现场。
//
// 只在「非草稿」的 file:// tab 上工作：草稿本来就没有落盘路径，没法恢复。
import { Project } from "@/core/Project";
import { store, activeTabAtom, tabsAtom } from "@/state";
import { atom } from "jotai";
import { Settings } from "@/core/service/Settings";
import { onOpenFile } from "@/core/service/GlobalMenu";
import { URI } from "vscode-uri";

/** 启动流程是否已经走完（恢复文件 / 决定显示启动页）—— 避免启动页闪一下 */
export const bootReadyAtom = atom(false);
/** 正在按偏好恢复上次会话 */
export const restoreInProgressAtom = atom(false);

const REPORT_DEBOUNCE_MS = 600;

function currentSnapshot(): { files: string[]; active: string } {
  const tabs = store
    .get(tabsAtom)
    .filter(
      (tab): tab is Project =>
        tab instanceof Project &&
        !tab.closing &&
        !tab.isDraft &&
        tab.uri.scheme === "file" &&
        tab.uri.fsPath.toLowerCase().endsWith(".prg"),
    );
  const files = tabs.map((tab) => decodeURIComponent(tab.uri.fsPath));
  const activeTab = store.get(activeTabAtom);
  const active =
    activeTab instanceof Project && !activeTab.isDraft && activeTab.uri.scheme === "file"
      ? decodeURIComponent(activeTab.uri.fsPath)
      : "";
  return { files, active: files.includes(active) ? active : (files[0] ?? "") };
}

export namespace SessionRestore {
  let started = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let lastPayload = "";

  /** 开始监听 tab 变化并上报（main 启动时调用一次） */
  export function start(): void {
    if (started) return;
    started = true;
    store.sub(tabsAtom, () => schedule());
    store.sub(activeTabAtom, () => schedule());
    window.addEventListener("pagehide", () => {
      if (timer) clearTimeout(timer);
      report(); // pagehide 里 fetch 用 keepalive，见下
    });
    // 刻意不在首帧上报：启动瞬间 tabs 还是空的，那一刻上报会把「上次会话」清掉，
    // 变成「每次启动都恢复不了」。等启动流程（恢复/打开文件）走完由 main 调 reportNow()。
  }

  /** 立即上报一次当前现场（启动流程结束时调用） */
  export function reportNow(): void {
    if (timer) clearTimeout(timer);
    report();
  }

  function schedule(): void {
    if (timer) clearTimeout(timer);
    timer = setTimeout(report, REPORT_DEBOUNCE_MS);
  }

  function report(): void {
    const snapshot = currentSnapshot();
    const payload = JSON.stringify(snapshot);
    if (payload === lastPayload) return;
    lastPayload = payload;
    void fetch("/api/session/restore", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: payload,
      keepalive: true,
    }).catch(() => {
      // 上报失败不影响编辑：下次 tab 变化会再报一次
      lastPayload = "";
    });
  }

  /**
   * 按设置偏好恢复上次会话。返回是否真的打开了文件。
   *
   * 恢复策略：按记录顺序逐个打开，最后把记录的激活项提到前台；
   * 单个文件打不开（被删/损坏）只跳过它，不阻断其余文件的恢复。
   */
  export async function restoreLastSession(): Promise<boolean> {
    if (!Settings.restoreLastSession) return false;
    let files: string[] = [];
    let active = "";
    try {
      const res = await fetch("/api/session/restore");
      if (!res.ok) return false;
      const body = (await res.json().catch(() => null)) as
        | { data?: { files?: string[]; active?: string } }
        | null;
      files = body?.data?.files ?? [];
      active = body?.data?.active ?? "";
    } catch {
      return false;
    }
    if (!files.length) return false;

    let opened = 0;
    for (const path of files) {
      try {
        const project = await onOpenFile(URI.file(path), "启动恢复");
        if (project) opened++;
      } catch (e) {
        console.warn("[nx-pg] 恢复文件失败", path, e);
      }
    }

    if (opened && active) {
      const target = store
        .get(tabsAtom)
        .find(
          (tab): tab is Project =>
            tab instanceof Project && !tab.closing && decodeURIComponent(tab.uri.fsPath) === active,
        );
      if (target) {
        const { TabWorkspace } = await import("@/core/TabWorkspace");
        TabWorkspace.focus(target.id);
      }
    }
    return opened > 0;
  }
}
