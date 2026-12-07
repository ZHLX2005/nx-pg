// .prg → 结构化数据（供 AI 读画布上下文）。
import { readFileSync } from 'node:fs';
import { decode } from '@msgpack/msgpack';
import { Uint8ArrayReader, Uint8ArrayWriter, ZipReader } from '@zip.js/zip.js';
import { badInput } from '../../core/errors/index.js';

export interface GraphNode {
  stageIndex: number;
  uuid: string;
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface GraphEdge {
  source: number;
  target: number;
}

async function readStageMsgpack(abs: string): Promise<unknown[]> {
  let bytes: Buffer;
  try {
    bytes = readFileSync(abs);
  } catch {
    throw badInput(`无法读取文件: ${abs}`);
  }
  const reader = new ZipReader(new Uint8ArrayReader(new Uint8Array(bytes)));
  const entries = new Map<string, Uint8Array>();
  for (const e of await reader.getEntries()) {
    entries.set(e.filename, (await (e as any).getData(new Uint8ArrayWriter())) as Uint8Array);
  }
  await reader.close();
  const stageBytes = entries.get('stage.msgpack');
  if (!stageBytes) throw badInput(`不是合法的 .prg（缺少 stage.msgpack）: ${abs}`);
  return decode(stageBytes) as unknown[];
}

const isRef = (v: unknown): v is { $: string } =>
  !!v && typeof v === 'object' && '$' in (v as Record<string, unknown>);
const refIndex = (v: { $: string }) => Number(String(v.$).slice(1));

export function extractGraph(stage: unknown[]): { nodes: GraphNode[]; edges: GraphEdge[] } {
  const nodeIdx: number[] = [];
  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];

  stage.forEach((obj, i) => {
    const o = obj as any;
    if (
      o &&
      typeof o === 'object' &&
      typeof o.text === 'string' &&
      o.collisionBox?.shapes?.[0]?.location &&
      o.collisionBox?.shapes?.[0]?.size
    ) {
      nodeIdx[i] = nodes.length;
      const loc = o.collisionBox.shapes[0].location;
      const size = o.collisionBox.shapes[0].size;
      nodes.push({ stageIndex: i, uuid: o.uuid, text: o.text, x: loc.x, y: loc.y, w: size.x, h: size.y });
    }
  });

  stage.forEach((obj) => {
    const o = obj as any;
    if (o && typeof o === 'object' && Array.isArray(o.associationList) && o.associationList.length === 2 && o.associationList.every(isRef)) {
      const [s, t] = o.associationList.map(refIndex) as [number, number];
      if (nodeIdx[s] !== undefined && nodeIdx[t] !== undefined) {
        edges.push({ source: nodeIdx[s]!, target: nodeIdx[t]! });
      }
    }
  });

  return { nodes, edges };
}

export function graphToMd(
  nodes: GraphNode[],
  edges: GraphEdge[],
  dir: 'lr' | 'tb' = 'lr',
): { md: string; warnings: string[] } {
  const children: number[][] = nodes.map(() => []);
  const hasParent: boolean[] = nodes.map(() => false);
  for (const e of edges) {
    children[e.source]!.push(e.target);
    hasParent[e.target] = true;
  }
  const lines: string[] = [];
  const warnings: string[] = [];
  const visited = new Set<number>();

  function emit(n: number, depth: number): void {
    if (visited.has(n)) {
      warnings.push(`忽略环边指向的节点: ${nodes[n]!.text.slice(0, 20)}`);
      return;
    }
    visited.add(n);
    const rows = nodes[n]!.text.split('\n');
    lines.push('#'.repeat(Math.min(depth + 1, 6)) + ' ' + rows[0]);
    for (const row of rows.slice(1)) lines.push(row);
    const sorted = [...children[n]!].sort((a, b) =>
      dir === 'lr' ? nodes[a]!.y - nodes[b]!.y : nodes[a]!.x - nodes[b]!.x,
    );
    for (const c of sorted) emit(c, depth + 1);
  }

  for (let i = 0; i < nodes.length; i++) {
    if (!hasParent[i]) emit(i, 0);
  }
  for (let i = 0; i < nodes.length; i++) {
    if (!visited.has(i)) emit(i, 0);
  }
  return { md: lines.join('\n'), warnings };
}

export async function readPrgGraph(abs: string) {
  const stage = await readStageMsgpack(abs);
  return { stage, ...extractGraph(stage) };
}

export async function readPrgMd(abs: string, dir: 'lr' | 'tb' = 'lr') {
  const { nodes, edges } = await readPrgGraph(abs);
  return graphToMd(nodes, edges, dir);
}