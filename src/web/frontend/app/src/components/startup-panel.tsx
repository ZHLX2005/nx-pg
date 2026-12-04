// 启动页（web 特有）：打开面板先看到「历史文件 + 新建」，而不是一个空草稿。
//
// 与参考项目 project-graph 的 WelcomeWindow 的关系：
//   - 排版与操作项沿用它的居中大卡片（主操作 + 最近文件列表 + 右侧设置）
//   - 差别是这里不再自动创建草稿。桌面版「先给一张空纸再弹欢迎窗」在浏览器里
//     会多出一个没有内容、又不知道该不该关的 tab；web 版直接给一个明确的入口页。
//
// 关掉最后一个文件时也回到这里（App.tsx 不再自动 onNewDraft）。
import { Button } from "@/components/ui/button";
import { openFileDialogAtom } from "@/components/open-file-dialog";
import { Project } from "@/core/Project";
import { RecentFileManager } from "@/core/service/dataFileService/RecentFileManager";
import { onNewDraft, onOpenFile } from "@/core/service/GlobalMenu";
import { Path } from "@/utils/path";
import SettingsWindow from "@/sub/SettingsWindow";
import { getVersion } from "@tauri-apps/api/app";
import { FolderOpen, HardDrive, LoaderCircle, Plus, Settings as SettingsIcon, Trash2 } from "lucide-react";
import { useAtom } from "jotai";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { URI } from "vscode-uri";

/** 最近文件里的一行：名称 + 路径 + 时间，hover 出现移除按钮 */
function RecentRow({
  file,
  onClick,
  onRemove,
  loading,
}: {
  file: RecentFileManager.RecentFile;
  onClick: () => void;
  onRemove: () => void;
  loading: boolean;
}) {
  const path = decodeURIComponent(file.uri.fsPath);
  const name = new Path(file.uri).nameWithoutExt || path;
  return (
    <div
      role="button"
      tabIndex={0}
      className="group hover:bg-accent/60 hover:border-border flex w-full cursor-pointer items-center gap-3 rounded-lg border border-transparent px-3 py-2 text-left transition-colors"
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onClick();
        }
      }}
    >
      <span className="bg-card text-muted-foreground flex size-9 shrink-0 items-center justify-center rounded-md border text-[10px]">
        {loading ? <LoaderCircle className="size-4 animate-spin" /> : "PRG"}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm">{name}</span>
        <span className="text-muted-foreground truncate text-xs">{path}</span>
      </span>
      <span className="text-muted-foreground hidden shrink-0 text-xs sm:inline">
        {file.time ? new Date(file.time).toLocaleString("zh-CN", { hour12: false }) : ""}
      </span>
      <span
        role="button"
        tabIndex={0}
        title="从历史中移除"
        className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive shrink-0 rounded p-1 opacity-0 transition-opacity group-hover:opacity-100"
        onClick={(e) => {
          e.stopPropagation();
          onRemove();
        }}
        onKeyDown={(e) => e.stopPropagation()}
      >
        <Trash2 className="size-3.5" />
      </span>
    </div>
  );
}

export default function StartupPanel() {
  const [recentFiles, setRecentFiles] = useState<RecentFileManager.RecentFile[]>([]);
  const [loadingRecent, setLoadingRecent] = useState(true);
  const [loadingPath, setLoadingPath] = useState("");
  const [version, setVersion] = useState("");
  const [workspace, setWorkspace] = useState("");
  const [, setOpenFileDialog] = useAtom(openFileDialogAtom);

  const refresh = useCallback(async () => {
    try {
      await RecentFileManager.sortTimeRecentFiles();
      const local = await RecentFileManager.getRecentFiles();
      // 服务端 recent（CLI `canvas dag` 生成的文件、`nx-pg recent add`）与面板的
      // localStorage 是两份数据：新浏览器 profile 下 localStorage 是空的，
      // 但服务端明明记着历史。两边合并，才叫「历史打开的文件」。
      let remote: RecentFileManager.RecentFile[] = [];
      try {
        const res = await fetch("/api/recent/list");
        const body = (await res.json().catch(() => null)) as
          | { data?: { files?: { path: string; lastOpenedAt?: string }[] } }
          | null;
        remote = (body?.data?.files ?? []).map((f) => ({
          uri: URI.file(f.path),
          time: f.lastOpenedAt ? Date.parse(f.lastOpenedAt) : 0,
        }));
      } catch {
        // 服务端不可达时只显示本地记录
      }
      const seen = new Set(local.map((f) => decodeURIComponent(f.uri.fsPath).toLowerCase()));
      const merged = [...local];
      for (const file of remote) {
        const key = decodeURIComponent(file.uri.fsPath).toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        merged.push(file);
      }
      merged.sort((a, b) => (b.time || 0) - (a.time || 0));
      // 历史里可能有已经被删掉/移走的文件（服务端记录不会自动清）。
      // 逐条问一下 exists，免得用户点开一个死链才看到报错。并发请求，本地开销可忽略。
      const alive = await Promise.all(
        merged.map(async (file) => {
          const path = decodeURIComponent(file.uri.fsPath);
          try {
            const res = await fetch(`/api/project/fs/exists?path=${encodeURIComponent(path)}`);
            const body = (await res.json().catch(() => null)) as { data?: { exists?: boolean } } | null;
            // 400 = 不在工作目录（前端也读不了），一并过滤
            return res.ok && body?.data?.exists === true;
          } catch {
            return true; // 服务端暂时不可达就保留，别把好好的记录藏起来
          }
        }),
      );
      setRecentFiles(merged.filter((_, i) => alive[i]));
    } catch (e) {
      console.warn("[nx-pg] 读取最近文件失败", e);
    } finally {
      setLoadingRecent(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    void getVersion()
      .then(setVersion)
      .catch(() => setVersion(""));
    void fetch("/api/project/workspace")
      .then((r) => r.json())
      .then((b) => setWorkspace(b?.data?.path ?? ""))
      .catch(() => setWorkspace(""));
  }, [refresh]);

  async function open(uri: URI | undefined, source: string) {
    if (loadingPath) return;
    setLoadingPath(uri ? decodeURIComponent(uri.fsPath) : "__dialog__");
    try {
      await onOpenFile(uri, source);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setLoadingPath("");
    }
  }

  async function removeRecent(uri: URI) {
    try {
      await RecentFileManager.removeRecentFileByUri(uri);
      await refresh();
    } catch (e) {
      toast.error("移除记录失败：" + (e instanceof Error ? e.message : String(e)));
    }
  }

  async function handleNew() {
    try {
      const project = await onNewDraft();
      // 新草稿立刻进渲染循环，粘贴图片 / 拖文件才有落点
      if (project instanceof Project) project.loop();
    } catch (e) {
      toast.error("新建画布失败：" + (e instanceof Error ? e.message : String(e)));
    }
  }

  return (
    <div className="bg-background text-foreground absolute inset-0 z-30 flex overflow-auto">
      <div className="m-auto flex w-full max-w-4xl flex-col gap-6 p-6 sm:gap-8">
        <header className="flex flex-col gap-1">
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-semibold sm:text-3xl">nx-pg</h1>
            {version && <span className="text-muted-foreground rounded-md border px-2 py-0.5 text-xs">{version}</span>}
          </div>
          <p className="text-muted-foreground text-sm">本机画布 · 打开一个文件，或新建一张空画布</p>
        </header>

        <div className="flex flex-col gap-6 sm:flex-row sm:gap-10">
          <div className="flex min-w-0 flex-1 flex-col gap-5">
            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={() => void handleNew()} className="gap-1.5">
                <Plus className="size-4" />
                新建画布
              </Button>
              <Button
                variant="outline"
                className="gap-1.5"
                data-testid="startup-open-file"
                onClick={() => setOpenFileDialog(true)}
              >
                <FolderOpen className="size-4" />
                打开文件
              </Button>
            </div>

            <section className="flex min-h-0 flex-col gap-2">
              <div className="flex items-baseline justify-between">
                <h2 className="text-sm font-medium">历史打开的文件</h2>
                {recentFiles.length > 0 && (
                  <span className="text-muted-foreground text-xs">共 {recentFiles.length} 条</span>
                )}
              </div>
              {loadingRecent ? (
                <div className="text-muted-foreground flex items-center gap-2 rounded-lg border border-dashed p-6 text-sm">
                  <LoaderCircle className="size-4 animate-spin" />
                  正在读取历史文件…
                </div>
              ) : recentFiles.length === 0 ? (
                <div className="text-muted-foreground rounded-lg border border-dashed p-6 text-center text-sm">
                  还没有打开过文件。新建一张画布，或从工作目录里打开一个 .prg。
                </div>
              ) : (
                <div className="flex max-h-[52vh] flex-col gap-0.5 overflow-auto pr-1">
                  {recentFiles.map((file) => (
                    <RecentRow
                      key={file.uri.toString()}
                      file={file}
                      loading={loadingPath === decodeURIComponent(file.uri.fsPath)}
                      onClick={() => void open(file.uri, "启动页-最近打开的文件")}
                      onRemove={() => void removeRecent(file.uri)}
                    />
                  ))}
                </div>
              )}
            </section>
          </div>

          <aside className="flex shrink-0 flex-col gap-1 sm:w-48">
            <button
              type="button"
              data-testid="startup-settings"
              className="hover:bg-accent flex cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-sm transition-colors"
              onClick={() => SettingsWindow.open("settings")}
            >
              <SettingsIcon className="size-4" />
              设置
            </button>
            <div className="text-muted-foreground mt-3 border-t pt-3 text-xs leading-5">
              同一时间只允许一个标签页编辑。新开的页面或刷新会让旧页面失效，避免两个页面各自保存、互相覆盖。
            </div>
          </aside>
        </div>

        {workspace && (
          <footer className="text-muted-foreground flex items-center gap-1.5 border-t pt-3 text-xs">
            <HardDrive className="size-3.5" />
            工作目录：<span className="truncate">{workspace}</span>
          </footer>
        )}
      </div>
    </div>
  );
}
