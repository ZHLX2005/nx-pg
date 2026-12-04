// 单标签页租约（web 特有）——同一时刻只允许一个页面编辑同一份画布。
//
// 背景：浏览器里开两个 tab 指向 127.0.0.1:7888，两张页面各自自动保存，
// 后写的会把先写的覆盖掉。服务端 /api/session/ping 负责仲裁（见 modules/session），
// 本模块只做三件事：
//   1. 每个页面加载时生成一个内存里的 clientId（刷新必然换新 id → 刷新即“接管”）
//   2. 定时 ping + 页面重新可见/获得焦点时立即 ping（切回失效页时马上能显示遮罩）
//   3. 失效后把 sessionLeaseAtom 置为 inactive，并让自动保存跳过写入
//
// 判定口径刻意「先信自己」：首次 ping 之前 assumed active，避免服务端刚好慢半拍时
// 页面自己先闪一下「已失效」。只有明确收到 active:false 才关掉编辑能力。
import { atom } from "jotai";
import { store } from "@/state";

export interface SessionLeaseState {
  /** 当前页面是否持有编辑权 */
  active: boolean;
  /** 是否已经拿到过服务端答复（首次 ping 前为 false） */
  checked: boolean;
}

export const sessionLeaseAtom = atom<SessionLeaseState>({ active: true, checked: false });

const PING_INTERVAL_MS = 2500;

function newClientId(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  }
}

export namespace SessionLease {
  // 只存内存：刷新页面必然生成新 id，这正是「刷新后反向接管」的机制。
  const clientId = newClientId();
  let started = false;
  let timer: ReturnType<typeof setInterval> | null = null;

  export function start(): void {
    if (started) return;
    started = true;

    void ping();
    timer = setInterval(() => void ping(), PING_INTERVAL_MS);

    // 定时 ping 最长要 2.5s 才反应过来；切回失效的 tab 时用户希望立刻看到提示，
    // 所以在可见性/焦点变化时补一次即时 ping。
    const kick = () => {
      if (document.visibilityState === "visible") void ping();
    };
    document.addEventListener("visibilitychange", kick);
    window.addEventListener("focus", kick);

    // 正常关闭页面时主动释放，让另一个页面能立刻接管（不必等旧 id 过期）。
    window.addEventListener("pagehide", () => {
      if (timer) clearInterval(timer);
      timer = null;
      try {
        // keepalive：页面卸载后请求仍能发出
        void fetch("/api/session/release", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ client: clientId }),
          keepalive: true,
        }).catch(() => {});
      } catch {
        // 忽略：释放是尽力而为
      }
    });
  }

  export function isActive(): boolean {
    return store.get(sessionLeaseAtom).active;
  }

  export function clientIdOf(): string {
    return clientId;
  }

  async function ping(): Promise<void> {
    try {
      const res = await fetch("/api/session/ping", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ client: clientId }),
      });
      if (!res.ok) return;
      const body = (await res.json().catch(() => null)) as { data?: { active?: boolean } } | null;
      const active = body?.data?.active !== false;
      const prev = store.get(sessionLeaseAtom);
      if (prev.active !== active || !prev.checked) {
        store.set(sessionLeaseAtom, { active, checked: true });
      }
    } catch {
      // 服务端不可达（比如正在重启）：保持现状，不因为一次网络抖动把人踢下线
    }
  }
}
