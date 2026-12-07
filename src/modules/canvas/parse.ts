// Markdown → 森林解析（纯函数，Node 侧无 DOM 依赖）。
import { badInput } from '../../core/errors/index.js';

const MAX_DEPTH = 200;
const LIST_RE = /^([-*+])\s+/;
const ORDERED_RE = /^(\d{1,9})([.)])\s+/;
const CHECKBOX_RE = /^\[( |x|X)\]\s+/;
const FENCE_RE = /^\s*(```|~~~)/;

export interface MdNode {
  title: string;
  lines: string[];
  children: MdNode[];
}

interface TokenHeading {
  kind: 'heading';
  depth: number;
  title: string;
}
interface TokenList {
  kind: 'list';
  indent: number;
  title: string;
}
interface TokenText {
  kind: 'text';
  text: string;
}
type Token = TokenHeading | TokenList | TokenText;

export function stripListMarker(line: string): string {
  let s = line;
  const m = s.match(LIST_RE) || s.match(ORDERED_RE);
  if (m) s = s.slice(m[0].length);
  const cb = s.match(CHECKBOX_RE);
  if (cb) s = s.slice(cb[0].length);
  return s.trim();
}

export function isListItem(line: string): boolean {
  const s = line.replace(/^[ \t]+/, '');
  return LIST_RE.test(s) || ORDERED_RE.test(s);
}

export function parseMdTree(md: string): { forest: MdNode[]; warnings: string[] } {
  if (typeof md !== 'string' || !md.trim()) throw badInput('md 内容为空');
  const lines = md.split(/\r?\n/);
  const warnings: string[] = [];

  let started = false;
  let inFence = false;
  const stack: { node: MdNode; depth: number }[] = [];
  const forest: MdNode[] = [];
  let lastHeadingDepth = -1;
  const listIndents: number[] = [];
  const tokens: Token[] = [];

  for (const raw of lines) {
    if (FENCE_RE.test(raw)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const heading = raw.match(/^(#{1,})\s+(.*)$/);
    if (heading) {
      tokens.push({ kind: 'heading', depth: heading[1]!.length - 1, title: heading[2]!.trim() });
      continue;
    }
    if (isListItem(raw)) {
      const expanded = raw.replace(/\t/g, '    ');
      const indent = expanded.length - expanded.trimStart().length;
      tokens.push({ kind: 'list', indent, title: stripListMarker(expanded.trim()) });
      continue;
    }
    tokens.push({ kind: 'text', text: raw.trim() });
  }

  for (const t of tokens) {
    if (t.kind === 'list' && t.indent > 0) listIndents.push(t.indent);
  }
  const unit = listIndents.length ? Math.min(...listIndents) : 4;

  for (const t of tokens) {
    let depth: number;
    if (t.kind === 'heading') {
      depth = t.depth;
      lastHeadingDepth = t.depth;
    } else if (t.kind === 'list') {
      const level = t.indent > 0 ? Math.floor(t.indent / unit) : 0;
      depth = lastHeadingDepth + 1 + level;
    } else {
      if (!started) {
        if (t.text) warnings.push(`忽略无归属的正文: ${t.text.slice(0, 20)}`);
        continue;
      }
      const top = stack[stack.length - 1];
      if (top && t.text) top.node.lines.push(t.text);
      continue;
    }
    started = true;
    const node: MdNode = { title: t.title, lines: [], children: [] };
    while (stack.length && stack[stack.length - 1]!.depth >= depth) stack.pop();
    const parent = stack[stack.length - 1];
    if (parent) parent.node.children.push(node);
    else forest.push(node);
    stack.push({ node, depth });
    if (depth > MAX_DEPTH) throw badInput(`嵌套过深（>${MAX_DEPTH} 层）`);
  }

  if (!forest.length) throw badInput('未解析出任何节点（需要标题或列表行）');
  return { forest, warnings };
}