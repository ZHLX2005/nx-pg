// 「这段文字是不是本地绝对路径」的判定。
//
// 为什么要单独一个纯 JS 模块：文本节点要在画布上渲染一个可双击的链接，而链接只该
// 出现在真正的本地路径上（http:// 不是、`C:` 这种盘符前缀也不是）。判定逻辑被
// Node 单测直接 import，所以这里不引任何前端依赖（CI 跑 Node 20，不支持直接 import .ts）。

const FILE_URL = /^file:\/\//i;
const SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i;
const WINDOWS_ABS = /^[a-zA-Z]:[\\/]/;
const UNC_ABS = /^\\\\[^\\]/;
const HOME = /^~([\\/]|$)/;
const POSIX_ABS = /^\/(?!\/)/;

/** 去掉文本节点里常见的首尾引号（半角 / 全角都处理） */
export function stripWrappingQuotes(value) {
  let s = String(value ?? "").trim();
  const pairs = [
    ['"', '"'],
    ["'", "'"],
    ["“", "”"],
    ["‘", "’"],
  ];
  for (const [left, right] of pairs) {
    if (s.length >= 2 && s.startsWith(left) && s.endsWith(right)) {
      s = s.slice(left.length, s.length - right.length).trim();
      break;
    }
  }
  return s;
}

/**
 * 是否是可以交给本机服务打开的绝对路径。
 * 只认绝对路径：相对路径在浏览器侧无法可靠解析，宁可不显示链接。
 */
export function isLocalPath(value) {
  const s = stripWrappingQuotes(value);
  if (!s) return false;
  // http/https/mailto 等一律不算；file:// 是本地路径的另一种写法
  if (SCHEME.test(s)) return FILE_URL.test(s);
  return WINDOWS_ABS.test(s) || UNC_ABS.test(s) || HOME.test(s) || POSIX_ABS.test(s);
}

/** 取路径最后一段做链接文案；路径本身太长时截断 */
export function shortPathName(value) {
  let s = stripWrappingQuotes(value).replace(FILE_URL, "");
  // file:///D:/x → /D:/x，去掉前导斜杠
  s = s.replace(/^\/+([a-zA-Z]:)/, "$1");
  // file:// 里的中文 / 空格是 %XX，链接文案要给人看，解开
  try {
    s = decodeURIComponent(s);
  } catch {
    // 非法转义保持原样
  }
  const parts = s.split(/[\\/]+/).filter(Boolean);
  const name = parts[parts.length - 1] ?? "";
  if (!name) return "路径";
  if (parts.length === 1 && /^[a-zA-Z]:$/.test(name)) return `${name}\\`;
  return name.length > 28 ? `${name.slice(0, 27)}…` : name;
}

/**
 * 从节点文字里找一个本地路径。逐行找，命中第一条就返回；找不到返回 null。
 * @returns {{ target: string, label: string } | null}
 */
export function findOpenTarget(text) {
  for (const rawLine of String(text ?? "").split(/\r?\n/)) {
    const target = stripWrappingQuotes(rawLine);
    if (!isLocalPath(target)) continue;
    return { target, label: `打开 ${shortPathName(target)}` };
  }
  return null;
}