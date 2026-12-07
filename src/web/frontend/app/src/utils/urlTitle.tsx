import type { UrlNode } from "@/core/stage/stageObject/entity/UrlNode";

/** 让本机服务去抓网页标题（浏览器直接 fetch 会被 CORS 挡住） */
export async function fetchPageTitle(url: string): Promise<string> {
  if (!/^https?:\/\//i.test(url)) return "";
  try {
    const res = await fetch("/api/system/url-title?url=" + encodeURIComponent(url));
    const body = (await res.json().catch(() => null)) as { ok?: boolean; data?: { title?: string } } | null;
    if (!res.ok || !body?.ok) return "";
    return String(body.data?.title ?? "").trim();
  } catch {
    return "";
  }
}

/**
 * 粘贴 URL 后异步补标题：只在「URL 没变、标题还是默认的 链接/空」时覆盖，
 * 避免把用户自己改过的标题冲掉。失败就保持默认标题，不影响节点创建。
 */
export async function autoFillUrlTitle(node: UrlNode) {
  const url = node.url;
  const title = await fetchPageTitle(url);
  if (title && node.url === url && (node.title === "链接" || node.title === "")) {
    node.rename(title);
  }
}