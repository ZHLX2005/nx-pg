// ---------- @tauri-apps/plugin-shell ----------
// 外链 → window.open（浏览器自己处理）；本地路径 → 交给本机服务 /api/system/open
// 转交给操作系统的默认程序（文件用该类型的默认应用，目录用文件资源管理器）。
//
// 为什么要绕服务端：浏览器不允许网页调起本地程序。桌面版 Tauri 的 shell.open
// 在 web 里没有等价能力，只能由同机的 node 进程代劳（见 src/modules/system）。
import { toast } from "sonner";

const WEB_URL = /^(https?:\/\/|mailto:|tel:)/i;

export async function open(url: string, openWith?: string): Promise<void> {
  const target = String(url ?? "").trim();
  if (!target) return;

  if (WEB_URL.test(target)) {
    // 同步调用 window.open，保住「用户手势」——async 里晚一步就会被弹窗拦截
    window.open(target, "_blank", "noopener,noreferrer");
    return;
  }

  // 本地路径（含 file://）：服务端校验存在性并调系统默认程序
  try {
    const res = await fetch("/api/system/open", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ path: target }),
    });
    const body = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
    if (!res.ok || !body?.ok) {
      toast.error(body?.error ?? `打开失败（${res.status}）`);
    }
  } catch (e) {
    toast.error("打开失败：" + (e instanceof Error ? e.message : String(e)));
  }
  void openWith;
}

export function Command(command: string) {
  return {
    async execute() {
      throw new Error(`[nx-pg] 无法在浏览器中执行命令: ${command}`);
    },
    async output() {
      throw new Error(`[nx-pg] 无法在浏览器中执行命令: ${command}`);
    },
  };
}
