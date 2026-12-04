// 「打开文件」选择器：列出工作区里的 .prg，最后一行是从本地文件导入。
//
// 为什么要有这个：浏览器里没有桌面版那种原生打开对话框（也不给网页真实本地路径）。
// nx-pg 的文件都在 workspace 下，所以先把工作区的 prg 列成一个列表让人点；
// 实在要开外部文件，就走浏览器的文件选择器（File System Access / input[type=file]）
// 把内容导入工作区再打开——这样保存链路（server fs 白名单）不需要为外部路径开口子。
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { onOpenFile } from "@/core/service/GlobalMenu";
import { cn } from "@/utils/cn";
import { FileUp, FolderOpen, HardDrive, LoaderCircle, RefreshCw } from "lucide-react";
import { atom, useAtom } from "jotai";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { URI } from "vscode-uri";

/** 全局开关：任何入口（启动页按钮、菜单 / Ctrl+O）都置 true 即可弹这个选择器 */
export const openFileDialogAtom = atom(false);

interface PrgEntry {
  name: string;
  path: string;
  size: number;
  mtimeMs: number;
}

function formatTime(ms: number): string {
  if (!ms) return "";
  const d = new Date(ms);
  return d.toLocaleString("zh-CN", { hour12: false });
}

async function fetchWorkspace(): Promise<string> {
  const res = await fetch("/api/project/workspace");
  const body = (await res.json().catch(() => null)) as { data?: { path?: string } } | null;
  return body?.data?.path ?? "";
}

/** 列工作区根目录 + 一级子目录里的 .prg（递归更深会让列表变成文件管理器，没必要） */
async function listPrgFiles(): Promise<PrgEntry[]> {
  const out: PrgEntry[] = [];
  async function scan(dir: string, depth: number) {
    const res = await fetch(`/api/project/fs/readdir?path=${encodeURIComponent(dir)}`);
    const body = (await res.json().catch(() => null)) as
      | { data?: { path?: string; entries?: { name: string; isDirectory: boolean; isFile: boolean; mtimeMs: number }[] } }
      | null;
    const base = body?.data?.path ?? dir;
    for (const e of body?.data?.entries ?? []) {
      const abs = base + (base.includes("\\") ? "\\" : "/") + e.name;
      if (e.isFile && e.name.toLowerCase().endsWith(".prg")) {
        out.push({ name: e.name, path: abs, size: 0, mtimeMs: e.mtimeMs });
      } else if (e.isDirectory && depth > 0 && !e.name.startsWith(".")) {
        await scan(abs, depth - 1).catch(() => {});
      }
    }
  }
  // 根目录路径传空 = 服务端返回 workspace
  await scan("", 1);
  return out.sort((a, b) => (b.mtimeMs || 0) - (a.mtimeMs || 0));
}

/** 浏览器文件选择：优先 File System Access，退回 input[type=file] */
async function pickLocalPrg(): Promise<File | null> {
  const picker = (window as unknown as { showOpenFilePicker?: (o: unknown) => Promise<{ getFile: () => Promise<File> }[]> })
    .showOpenFilePicker;
  if (typeof picker === "function") {
    try {
      const [handle] = await picker({
        multiple: false,
        types: [{ description: "nx-pg 工程", accept: { "application/octet-stream": [".prg"] } }],
      });
      return handle ? await handle.getFile() : null;
    } catch (e) {
      if ((e as { name?: string })?.name === "AbortError") return null;
      // 其它错误（浏览器不支持该 MIME 声明等）回退到 input
    }
  }
  return await new Promise<File | null>((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".prg";
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.oncancel = () => resolve(null);
    input.click();
  });
}

async function fileToBase64(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error ?? new Error("读取文件失败"));
    reader.readAsDataURL(file);
  });
  const comma = dataUrl.indexOf(",");
  return comma >= 0 ? dataUrl.slice(comma + 1) : "";
}

/** 本地文件 → 写进 workspace → 返回落盘绝对路径（同名自动加时间戳，绝不覆盖） */
async function importLocalPrg(file: File): Promise<string> {
  const b64 = await fileToBase64(file);
  const stem = file.name.replace(/\.prg$/i, "").replace(/[\\/:*?"<>|]/g, "_") || "imported";
  let name = `${stem}.prg`;
  const existsRes = await fetch(`/api/project/fs/exists?path=${encodeURIComponent(name)}`);
  const existsBody = (await existsRes.json().catch(() => null)) as { data?: { exists?: boolean } } | null;
  if (existsBody?.data?.exists) name = `${stem}-${Date.now()}.prg`;

  const res = await fetch("/api/project/fs/write", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ path: name, b64 }),
  });
  const body = (await res.json().catch(() => null)) as { ok?: boolean; data?: { path?: string }; error?: string } | null;
  if (!res.ok || !body?.ok || !body.data?.path) {
    throw new Error(body?.error ?? `导入失败（${res.status}）`);
  }
  return body.data.path;
}

export default function OpenFileDialog() {
  const [open, setOpen] = useAtom(openFileDialogAtom);
  const [entries, setEntries] = useState<PrgEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState("");
  const [busyPath, setBusyPath] = useState("");
  const [workspace, setWorkspace] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const [list, ws] = await Promise.all([listPrgFiles(), fetchWorkspace()]);
      setEntries(list);
      setWorkspace(ws);
    } catch (e) {
      toast.error("读取工作区失败：" + (e instanceof Error ? e.message : String(e)));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setFilter("");
    void refresh();
  }, [open, refresh]);

  const shown = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter((e) => e.name.toLowerCase().includes(q) || e.path.toLowerCase().includes(q));
  }, [entries, filter]);

  async function openOne(path: string) {
    if (busyPath) return;
    setBusyPath(path);
    try {
      const project = await onOpenFile(URI.file(path), "打开文件-工作区列表");
      if (project) setOpen(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyPath("");
    }
  }

  async function openFromLocal() {
    try {
      const file = await pickLocalPrg();
      if (!file) return;
      setBusyPath("__local__");
      const abs = await importLocalPrg(file);
      toast.message(`已导入到工作区：${file.name}（原文件不受影响）`);
      await refresh();
      const project = await onOpenFile(URI.file(abs), "打开文件-本地导入");
      if (project) setOpen(false);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (!/AbortError/i.test(msg)) toast.error("打开本地文件失败：" + msg);
    } finally {
      setBusyPath("");
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="flex max-h-[75vh] flex-col gap-3 sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>打开文件</DialogTitle>
          <DialogDescription className="flex items-center gap-1.5 text-xs">
            <HardDrive className="size-3.5" />
            <span className="truncate">{workspace || "工作区"}</span>
          </DialogDescription>
        </DialogHeader>

        <div className="flex items-center gap-2">
          <Input
            placeholder="按文件名过滤…"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            autoFocus
          />
          <Button variant="ghost" size="icon" title="刷新" onClick={() => void refresh()} disabled={loading}>
            <RefreshCw className={cn("size-4", loading && "animate-spin")} />
          </Button>
        </div>

        <div className="flex min-h-[12rem] flex-1 flex-col gap-0.5 overflow-auto rounded-md border p-1">
          {loading && !entries.length ? (
            <div className="text-muted-foreground flex flex-1 items-center justify-center gap-2 text-sm">
              <LoaderCircle className="size-4 animate-spin" />
              正在读取工作区…
            </div>
          ) : shown.length === 0 ? (
            <div className="text-muted-foreground flex flex-1 items-center justify-center text-sm">
              {entries.length ? "没有匹配的文件" : "工作区里还没有 .prg 文件"}
            </div>
          ) : (
            shown.map((e) => (
              <button
                key={e.path}
                type="button"
                data-testid="open-file-row"
                className="hover:bg-accent flex w-full cursor-pointer items-center gap-3 rounded px-2 py-1.5 text-left"
                onClick={() => void openOne(e.path)}
                disabled={!!busyPath}
              >
                <FileUp className="text-muted-foreground size-4 shrink-0" />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm">{e.name}</span>
                  <span className="text-muted-foreground truncate text-xs">{e.path}</span>
                </span>
                <span className="text-muted-foreground hidden shrink-0 text-xs sm:inline">
                  {formatTime(e.mtimeMs)}
                </span>
                {busyPath === e.path && <LoaderCircle className="size-4 shrink-0 animate-spin" />}
              </button>
            ))
          )}
        </div>

        {/* 最后一项：从本地文件打开（会把副本导入工作区） */}
        <button
          type="button"
          data-testid="open-file-local"
          className="hover:bg-accent flex w-full cursor-pointer items-center gap-3 rounded-md border px-3 py-2.5 text-left"
          onClick={() => void openFromLocal()}
          disabled={!!busyPath}
        >
          <FolderOpen className="size-4 shrink-0" />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-sm">从本地文件打开…</span>
            <span className="text-muted-foreground text-xs">
              唤起系统文件选择器；选中的 .prg 会复制一份到工作区再打开，原文件不受影响
            </span>
          </span>
          {busyPath === "__local__" && <LoaderCircle className="size-4 shrink-0 animate-spin" />}
        </button>
      </DialogContent>
    </Dialog>
  );
}
