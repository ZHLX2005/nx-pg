// canvas 域 actions：md → .prg / .prg → 结构化数据 / 激活文件 / 注入队列。
import { z } from 'zod';
import { writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { action } from '../../../runtime/action-decorator.js';
import { ActionBase, type ActionInput, type ActionRunMeta } from '../../../runtime/action-base.js';
import { badInput } from '../../../core/errors/index.js';
import { getWorkspace, resolveWorkspacePath } from '../../../core/workspace.js';
import { DEFAULT_PORT } from '../../../core/paths.js';
import { createStore } from '../../../core/store.js';
import { parseMdTree } from '../parse.js';
import { layoutTree } from '../layout.js';
import { buildPrgBytes } from '../prg.js';
import { readPrgGraph, readPrgMd } from '../export.js';

const BLOCK_SPLIT_RE = /^\s*(-{3,}|\*{3,}|_{3,})\s*$/;
const INJECT_MAX_MD_BYTES = 256 * 1024;
const INJECT_MAX_QUEUE = 20;

const dirEnum = z.enum(['lr', 'tb']).default('lr').describe('排版方向：lr 左右 / tb 上下');

async function getInjectStore() {
  return createStore<{ items?: unknown[] }>('inject-queue.json');
}

function dedupeName(workspace: string, name: string): string {
  const safe = name.replace(/[\\/:*?"<>|]/g, '').trim() || 'canvas-dag';
  if (!safe.toLowerCase().endsWith('.prg')) return dedupeName(workspace, safe + '.prg');
  if (!existsSync(join(workspace, safe))) return safe;
  const stem = safe.slice(0, -4);
  for (let i = 2; i < 1000; i++) {
    const candidate = `${stem}-${i}.prg`;
    if (!existsSync(join(workspace, candidate))) return candidate;
  }
  throw badInput(`重名文件过多: ${safe}`);
}

function slugify(text: string): string {
  const s = String(text)
    .trim()
    .replace(/[\s\p{P}\p{S}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return s || 'canvas-dag';
}

async function readInput(ctx: { text?: string; file?: string }, meta?: ActionRunMeta): Promise<string> {
  if (ctx.file) {
    const { readFile } = await import('node:fs/promises');
    const { resolve } = await import('node:path');
    return readFile(resolve(ctx.file), 'utf8');
  }
  if (ctx.text === '-') {
    if (!meta || meta.transport !== 'cli') throw badInput('stdin 输入（text=-）仅支持 CLI');
    const { readFileSync } = await import('node:fs');
    if (process.stdin.isTTY) {
      throw badInput(
        "stdin 为终端。多行 md 推荐 heredoc: nx-pg canvas dag - --dir lr <<'EOF' + 换行写 md 后单独一行顶格 EOF；或用 --file <路径>",
      );
    }
    const md = readFileSync(0, 'utf8');
    if (!md.trim()) {
      throw badInput(
        "stdin 为空。多行 md 推荐 heredoc: nx-pg canvas dag - --dir lr <<'EOF' + 换行写 md 后单独一行顶格 EOF；或用 --file <路径>",
      );
    }
    return md;
  }
  if (typeof ctx.text === 'string' && ctx.text.trim()) return ctx.text;
  throw badInput('缺少输入：传位置参数 <text>、--file <路径>，或 CLI 下 text=- 走 stdin');
}

const dagInput = z.object({
  text: z.string().optional().describe('md 文本（也可用 --file / CLI stdin）'),
  file: z.string().optional().describe('从文件读 md'),
  dir: dirEnum,
  name: z.string().optional().describe('输出文件名'),
  open: z.boolean().optional().describe('生成后打开（前端/CLI 自行处理）'),
});

export class CanvasDagAction extends ActionBase<typeof dagInput> {
  @action({
    id: 'canvas.dag',
    cli: ['canvas', 'dag'],
    http: ['POST', '/api/canvas/dag'],
    summary: '提交 md 多级列表 → 生成排版好的树 .prg（--- 分隔多块 dag；单行 = 独立节点）',
    args: ['text'],
    input: dagInput,
    render: (r) => {
      const dirLabel = r.dir === 'tb' ? '上下树' : '左右树';
      const lines = [
        `已生成 ${r.path}（${r.blocks} 块 / ${r.nodes} 节点 / ${r.edges} 连线，${dirLabel}）`,
        `打开: http://127.0.0.1:${DEFAULT_PORT}/?open=${encodeURIComponent(r.name)}（先 nx-pg serve）`,
        `或注入当前画布: nx-pg canvas inject --file <md路径>`,
      ];
      for (const w of r.warnings) lines.push(`提示: ${w}`);
      return lines.join('\n');
    },
  })
  override async run(ctx: ActionInput<this['_input']>, meta?: ActionRunMeta) {
    const md = await readInput(ctx, meta);
    const dir = ctx.dir as 'lr' | 'tb';
    const blocks = md
      .split(/\r?\n/)
      .reduce<string[][]>(
        (acc, line) => {
          if (BLOCK_SPLIT_RE.test(line)) acc.push([]);
          else acc[acc.length - 1]!.push(line);
          return acc;
        },
        [[]],
      )
      .map((lines) => lines.join('\n').trim())
      .filter((b) => b);

    if (!blocks.length) throw badInput('输入为空');

    const warnings: string[] = [];
    const allNodes: ReturnType<typeof layoutTree>['nodes'] = [];
    const allEdges: [number, number][] = [];
    let cursor = { x: 100, y: 100 };
    const blockNames: string[] = [];

    for (const block of blocks) {
      let forest;
      try {
        const r = parseMdTree(block);
        forest = r.forest;
        warnings.push(...r.warnings.map((w) => `[块${blockNames.length + 1}] ${w}`));
      } catch (e) {
        if (/未解析出任何节点/.test((e as Error).message)) {
          forest = [{ title: block.replace(/\n/g, ' '), lines: [], children: [] }];
        } else {
          throw e;
        }
      }
      const layout = layoutTree(forest, dir, cursor);
      const maxMain = Math.max(...layout.nodes.map((n) => (dir === 'tb' ? n.y + n.h : n.x + n.w)));
      if (dir === 'tb') {
        cursor = { x: cursor.x, y: maxMain + 160 };
      } else {
        const maxCross = Math.max(...layout.nodes.map((n) => n.y + n.h));
        cursor = { x: cursor.x, y: maxCross + 160 };
      }
      const base = allNodes.length;
      for (const n of layout.nodes) allNodes.push(n);
      for (const [p, c] of layout.edges) allEdges.push([p + base, c + base]);
      blockNames.push(forest.length === 1 ? forest[0]!.title : `root(${forest.length}块)`);
    }

    const bytes = await buildPrgBytes(allNodes, allEdges, dir);
    const workspace = await getWorkspace();
    const fileName = dedupeName(workspace, ctx.name || slugify(blockNames[0]!));
    const abs = await resolveWorkspacePath(fileName);
    await mkdir(dirname(abs), { recursive: true });
    await writeFile(abs, bytes);
    return {
      path: abs,
      name: fileName,
      dir,
      blocks: blocks.length,
      nodes: allNodes.length,
      edges: allEdges.length,
      warnings,
    };
  }
}

const exportInput = z.object({
  file: z.string().min(1).describe('要读的 .prg（相对工作目录）'),
  format: z.enum(['md', 'json']).default('md').describe('输出格式'),
  dir: dirEnum,
});

export class CanvasExportAction extends ActionBase<typeof exportInput> {
  @action({
    id: 'canvas.export',
    cli: ['canvas', 'export'],
    http: ['POST', '/api/canvas/export'],
    summary: '读 .prg 结构化输出（--format md 层级文本可再导回；--format json 全量数据）',
    input: exportInput,
    render: (r) => (r.md !== undefined ? r.md : `${r.nodes.length} 节点 / ${r.edges.length} 连线`),
  })
  override async run(ctx: ActionInput<this['_input']>) {
    const abs = await resolveWorkspacePath(ctx.file);
    if (ctx.format === 'json') {
      const { nodes, edges } = await readPrgGraph(abs);
      return { path: abs, nodes, edges };
    }
    const { md, warnings } = await readPrgMd(abs, ctx.dir as 'lr' | 'tb');
    return { path: abs, md, warnings };
  }
}

const empty = z.object({});

export class CanvasActiveGetAction extends ActionBase<typeof empty> {
  @action({
    id: 'canvas.active.get',
    cli: ['canvas', 'active'],
    http: ['GET', '/api/canvas/active'],
    summary: '查看主面板当前激活的 prg（前端上报；未上报时返回空）',
    input: empty,
    render: (r) => (r.active ? `${r.active.path}（${r.active.at}）` : '(面板未上报激活文件)'),
  })
  override async run(_ctx: ActionInput<this['_input']>) {
    const store = await createStore<{ active?: unknown }>('canvas-active.json');
    const active = await store.get('active');
    return { active: active || null };
  }
}

const activeSetInput = z.object({
  path: z.string().min(1).describe('激活文件路径'),
  name: z.string().optional().describe('文件名'),
});

export class CanvasActiveSetAction extends ActionBase<typeof activeSetInput> {
  @action({
    id: 'canvas.active.set',
    cli: ['canvas', 'active', 'report'],
    http: ['POST', '/api/canvas/active'],
    summary: '上报主面板当前激活的 prg（前端自动调用；body: { path, name }）',
    input: activeSetInput,
  })
  override async run(ctx: ActionInput<this['_input']>) {
    const store = await createStore<{ active?: unknown }>('canvas-active.json');
    const active = { path: ctx.path, name: ctx.name || basename(ctx.path), at: new Date().toISOString() };
    await store.set('active', active);
    return { active };
  }
}

const injectInput = z.object({
  text: z.string().optional().describe('md 文本'),
  file: z.string().optional().describe('从文件读 md'),
  dir: dirEnum,
});

export class CanvasInjectAction extends ActionBase<typeof injectInput> {
  @action({
    id: 'canvas.inject',
    cli: ['canvas', 'inject'],
    http: ['POST', '/api/canvas/inject'],
    summary: '把 md 树注入面板当前打开的画布（不落盘；队列制，前端自动拉取）',
    args: ['text'],
    input: injectInput,
    render: (r) => {
      const lines = [
        `已提交注入队列（${r.nodes} 节点 / ${r.edges} 连线），前端将在 2s 内注入当前画布`,
        r.target ? `目标: ${r.target.name || r.target.path}` : '目标: 面板当前激活画布（未上报则注入会丢弃）',
      ];
      for (const w of r.warnings || []) lines.push(`提示: ${w}`);
      return lines.join('\n');
    },
  })
  override async run(ctx: ActionInput<this['_input']>, meta?: ActionRunMeta) {
    const md = await readInput(ctx, meta);
    const dir = ctx.dir as 'lr' | 'tb';
    if (Buffer.byteLength(md, 'utf8') > INJECT_MAX_MD_BYTES) {
      throw badInput(`注入内容过大（${Buffer.byteLength(md, 'utf8')} bytes > ${INJECT_MAX_MD_BYTES}）`);
    }

    let nodes = 1;
    let edges = 0;
    try {
      const r = parseMdTree(md);
      const layout = layoutTree(r.forest, dir, { x: 0, y: 0 });
      nodes = layout.nodes.length;
      edges = layout.edges.length;
    } catch (e) {
      if (!/未解析出任何节点/.test((e as Error).message)) throw e;
    }

    const store = await getInjectStore();
    const queue = ((await store.get('items')) || []).slice(-(INJECT_MAX_QUEUE - 1));
    const item = { id: crypto.randomUUID(), at: new Date().toISOString(), dir, md, nodes, edges };
    queue.push(item);
    await store.set('items', queue);

    const activeStore = await createStore<{ active?: { path: string; name?: string } }>('canvas-active.json');
    const active = await activeStore.get('active');
    return { queued: true, id: item.id, nodes: item.nodes, edges: item.edges, target: active || null };
  }
}

export class CanvasInjectFetchAction extends ActionBase<typeof empty> {
  @action({
    id: 'canvas.inject.fetch',
    cli: ['canvas', 'inject', 'fetch'],
    http: ['GET', '/api/canvas/inject'],
    summary: '取走注入队列全部条目（take-all；前端轮询调用）',
    input: empty,
    render: (r) =>
      r.items.length
        ? r.items.map((it: any) => `  [${it.at}] ${it.nodes} 节点（${it.dir}）`).join('\n')
        : '(队列为空)',
  })
  override async run(_ctx: ActionInput<this['_input']>) {
    const store = await getInjectStore();
    const items = (await store.get('items')) || [];
    await store.set('items', []);
    return { items };
  }
}