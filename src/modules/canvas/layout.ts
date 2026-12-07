// 树排版（纯函数）：森林 → 节点矩形 + 边。
import type { MdNode } from './parse.js';

const FONT = 32;
const CHAR_W = { cjk: FONT, ascii: FONT * 0.55 };
const PAD = 28;
const LINE_H = 48;
const MIN_W = 75;
const GAP_MAIN = 90;
const GAP_CROSS = 30;
const SAFETY = 1.15;

export interface LayoutNode {
  text: string;
  w: number;
  h: number;
  x: number;
  y: number;
  depth?: number;
}

export function estimateSize(text: string): { w: number; h: number } {
  const rows = String(text).split('\n');
  let w = MIN_W;
  for (const row of rows) {
    let rowW = 0;
    for (const ch of row) {
      const code = ch.codePointAt(0)!;
      const isCjk =
        (code >= 0x2e80 && code <= 0x9fff) ||
        (code >= 0xf900 && code <= 0xfaff) ||
        (code >= 0xff00 && code <= 0xffef) ||
        (code >= 0x3000 && code <= 0x303f);
      rowW += isCjk ? CHAR_W.cjk : CHAR_W.ascii;
    }
    if (rowW > w) w = rowW;
  }
  return {
    w: Math.max(MIN_W, Math.ceil(w * SAFETY) + PAD),
    h: Math.ceil(rows.length * LINE_H * SAFETY + PAD),
  };
}

export function layoutTree(
  forest: MdNode[],
  dir: 'lr' | 'tb' = 'lr',
  origin: { x: number; y: number } = { x: 100, y: 100 },
): { nodes: LayoutNode[]; edges: [number, number][] } {
  const roots: MdNode[] = forest.length === 1 ? forest : [{ title: 'root', lines: [], children: forest }];
  const nodes: LayoutNode[] = [];
  const edges: [number, number][] = [];
  const depthMaxMain: number[] = [];
  const isLr = dir === 'lr';
  const main = (s: { w: number; h: number }) => (isLr ? s.w : s.h);
  const cross = (s: { w: number; h: number }) => (isLr ? s.h : s.w);
  const gapMain = isLr ? GAP_MAIN : Math.round(GAP_MAIN * 0.6);

  function place(node: MdNode, depth: number, cursor: number): { span: number; index: number } {
    const text = node.lines.length ? node.title + '\n' + node.lines.join('\n') : node.title;
    const size = estimateSize(text);
    const index = nodes.length;
    nodes.push({ text, w: size.w, h: size.h, x: 0, y: 0, depth });
    depthMaxMain[depth] = Math.max(depthMaxMain[depth] || 0, main(size));

    if (!node.children.length) {
      if (isLr) nodes[index]!.y = cursor;
      else nodes[index]!.x = cursor;
      return { span: cross(size), index };
    }

    let c = cursor;
    const childIdxs: number[] = [];
    for (const child of node.children) {
      const r = place(child, depth + 1, c);
      childIdxs.push(r.index);
      c += r.span + GAP_CROSS;
    }
    const childSpan = c - GAP_CROSS - cursor;

    const first = nodes[childIdxs[0]!]!;
    const last = nodes[childIdxs[childIdxs.length - 1]!]!;
    const spanStart = isLr ? first.y : first.x;
    const spanEnd = isLr ? last.y + last.h : last.x + last.w;
    const selfCross = (spanStart + spanEnd) / 2 - cross(size) / 2;
    if (isLr) nodes[index]!.y = selfCross;
    else nodes[index]!.x = selfCross;

    for (const ci of childIdxs) edges.push([index, ci]);
    return { span: Math.max(childSpan, cross(size)), index };
  }

  for (const root of roots) place(root, 0, 0);

  const depthOffset: number[] = [];
  let acc = 0;
  for (let d = 0; d < depthMaxMain.length; d++) {
    depthOffset[d] = acc;
    acc += (depthMaxMain[d] || 0) + gapMain;
  }
  for (const n of nodes) {
    const pos = depthOffset[n.depth ?? 0] || 0;
    if (isLr) n.x = pos;
    else n.y = pos;
    delete n.depth;
  }

  let minX = Infinity;
  let minY = Infinity;
  for (const n of nodes) {
    if (n.x < minX) minX = n.x;
    if (n.y < minY) minY = n.y;
  }
  const offX = origin.x - minX;
  const offY = origin.y - minY;
  for (const n of nodes) {
    n.x = Math.round(n.x + offX);
    n.y = Math.round(n.y + offY);
  }

  return { nodes, edges };
}