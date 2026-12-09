// 文本节点里「可以点一下去做点什么」的行：本地路径 → 打开；`!命令` / `！命令` → 执行。
//
// 纯函数、零前端依赖：Node 单测直接 import（CI 用 Node 20，不支持 strip-types，保持 .js）。
// 判定顺序 = 行顺序：哪一行先命中就用哪一行，不在一段话里做隐式提取。

import { findOpenTarget, stripWrappingQuotes } from "./localPathTarget.js";

/** 执行命令的标识符：半角（程序员常用）与全角都认 */
export const EXEC_PREFIXES = ["!", "！"];

/** 网页链接：文本节点里出现 http(s):// 也可以单击打开 */
const WEB_URL = /^https?:\/\/[^\s]+$/i;

// 中文输入法下写命令很容易带出全角标点。这些字符在 cmd / sh 里本来也无法作为语法使用，
// 统一换成半角；中文、字母、数字等实参保持原样。
const FULLWIDTH_PUNCTUATION = new Map([
  ["“", '"'],
  ["”", '"'],
  ["‘", "'"],
  ["’", "'"],
  ["：", ":"],
  ["；", ";"],
  ["，", ","],
  ["（", "("],
  ["）", ")"],
  ["／", "/"],
  ["＼", "\\"],
  ["＝", "="],
  ["　", " "],
]);

/** 全角标点 → 半角（只换标点，不碰中文正文） */
export function normalizeCommandText(text) {
  let out = "";
  for (const ch of String(text ?? "")) {
    out += FULLWIDTH_PUNCTUATION.get(ch) ?? ch;
  }
  return out;
}

/** 链接文案用的命令摘要：压掉多余空白并截断 */
export function shortCommand(command, max = 40) {
  const s = String(command ?? "")
    .replace(/\s+/g, " ")
    .trim();
  if (s.length <= max) return s;
  return `${s.slice(0, max - 1)}…`;
}

/**
 * 解析一行「!命令 / ！命令」。
 * @returns {{ kind: "exec", command: string, label: string } | null}
 */
export function parseCommandLine(line) {
  const trimmed = String(line ?? "").trim();
  const prefix = EXEC_PREFIXES.find((p) => trimmed.startsWith(p));
  if (!prefix) return null;
  const command = normalizeCommandText(trimmed.slice(prefix.length)).trim();
  if (!command) return null;
  return { kind: "exec", command, label: `执行 ${shortCommand(command)}` };
}

/**
 * 动作条（节点底部那条可单击的链接区）的高度。
 * 与正文的字体、内边距等比：链接字号是正文的一半（对齐 project-graph 的 UrlNode）。
 */
export function actionStripHeight(fontSize, padding) {
  const linkFont = Math.max(10, fontSize * 0.5);
  return Math.ceil(linkFont * 1.5 + padding);
}

/**
 * 从节点文字里找第一条可执行动作：`!命令` / `！命令`、网页链接、本地绝对路径
 * （逐行，先到先得）。
 * @returns {{ kind: "exec", command: string, label: string } | { kind: "open", target: string, label: string } | null}
 */
export function findTextNodeAction(text) {
  for (const rawLine of String(text ?? "").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const command = parseCommandLine(line);
    if (command) return command;
    const url = stripWrappingQuotes(line);
    if (WEB_URL.test(url)) {
      return { kind: "open", target: url, label: `打开 ${shortCommand(url)}` };
    }
    const open = findOpenTarget(line);
    if (open) return { kind: "open", target: open.target, label: open.label };
  }
  return null;
}