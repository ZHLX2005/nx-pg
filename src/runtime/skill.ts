// skill 命令域：把随包 skill 装到 ~/.claude/skills、或导出给外部 agent。
// 平台级能力，挂在 runtime/skill.ts。
import * as fsp from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { assertSafeName, APP_NAME } from '../core/paths.js';
import { badInput, notFound } from '../core/errors/index.js';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
export const ASSETS_DIR = join(__dirname, '..', '..', 'assets');
export const DEFAULT_SKILLS_DIR = join(process.env.HOME || process.env.USERPROFILE || '', '.claude', 'skills');
export const SKILL_NAME = APP_NAME;
const SENTINEL = '# --- begin skill content (do not modify this line) ---';

export interface InstallResult {
  status: 'ok' | 'conflict';
  skipped?: boolean;
  installed?: boolean;
  replaced?: boolean;
  path: string;
  files: number | string[];
  count?: number;
}

export interface AllInstallResult {
  status: 'ok';
  all: true;
  skills: (InstallResult & { name: string })[];
}

async function exists(p: string): Promise<boolean> {
  try {
    await fsp.access(p);
    return true;
  } catch {
    return false;
  }
}

export async function bundledSkillNames(): Promise<string[]> {
  try {
    const entries = await fsp.readdir(ASSETS_DIR, { withFileTypes: true });
    return entries.filter((e) => e.isDirectory()).map((e) => e.name);
  } catch {
    return [];
  }
}

export async function installBundledSkill({
  name = SKILL_NAME,
  to,
  force,
}: { name?: string; to?: string; force?: boolean } = {}): Promise<InstallResult> {
  name = assertSafeName(name);
  const src = join(ASSETS_DIR, name);
  if (!existsSync(join(src, 'SKILL.md'))) {
    const available = (await bundledSkillNames()).join(', ');
    throw notFound(`未找到内置 skill: ${name}（可用: ${available || '(assets/ 下无 skill)'}）`);
  }
  const dst = join(to || DEFAULT_SKILLS_DIR, name);
  const files = await diffTrees(src, dst);
  if (!files.length) return { status: 'ok', skipped: true, path: dst, files: 0 };

  const existsDst = await exists(dst);
  if (existsDst && !force) {
    return { status: 'conflict', path: dst, files, count: files.length };
  }
  if (existsDst) await fsp.rm(dst, { recursive: true, force: true });
  await fsp.cp(src, dst, { recursive: true, dereference: true, force: true });
  return { status: 'ok', installed: !existsDst, replaced: existsDst, path: dst, files: files.length };
}

/** skill install --all：一次装齐 assets/ 下所有含 SKILL.md 的 skill，直接覆盖。 */
export async function installAllBundledSkills({ to }: { to?: string } = {}): Promise<AllInstallResult> {
  const names: string[] = [];
  for (const n of await bundledSkillNames()) {
    if (existsSync(join(ASSETS_DIR, n, 'SKILL.md'))) names.push(n);
  }
  names.sort();
  if (!names.length) {
    throw notFound('assets/ 下没有可分发的 skill（没有含 SKILL.md 的目录）');
  }

  const skills: (InstallResult & { name: string })[] = [];
  for (const n of names) {
    skills.push({ name: n, ...(await installBundledSkill({ name: n, to, force: true })) });
  }
  return { status: 'ok', all: true, skills };
}

export interface SkillGetResult {
  skillName: string;
  ref: string;
  content: string;
  contentBytes: number;
  install: InstallResult;
}

/** skill get：读文档 + 顺手按 install 逻辑装（幂等）。 */
export async function getSkill({
  name = SKILL_NAME,
  ref = '',
  to,
  force,
}: { name?: string; ref?: string; to?: string; force?: boolean } = {}): Promise<SkillGetResult> {
  name = assertSafeName(name);
  let rel: string;
  if (!ref || ref === 'SKILL.md') rel = 'SKILL.md';
  else if (ref.includes('/') || ref.startsWith('./')) rel = ref.replace(/^\.\//, '');
  else {
    const a = join(ASSETS_DIR, name, 'references', `${ref}.md`);
    const b = join(ASSETS_DIR, name, `${ref}.md`);
    if (await exists(a)) rel = join('references', `${ref}.md`);
    else if (await exists(b)) rel = `${ref}.md`;
    else {
      const refs = await listRefs(name);
      throw badInput(`未知 ref: ${ref}（可用: SKILL.md, ${refs.join(', ')}）`);
    }
  }
  if (rel.includes('..')) throw badInput(`ref 路径不允许包含 '..': ${ref}`);
  const file = join(ASSETS_DIR, name, rel);
  if (!join(file).startsWith(join(ASSETS_DIR, name))) throw badInput(`ref 越界: ${ref}`);

  let content: string;
  try {
    content = await fsp.readFile(file, 'utf8');
  } catch {
    throw notFound(`未找到 skill 文档: ${name}/${rel}`);
  }
  const install = await installBundledSkill({ name, to, force });
  return { skillName: name, ref: rel, content, contentBytes: Buffer.byteLength(content, 'utf8'), install };
}

export function skillGetPrefix(name: string, ref: string): string {
  return [
    `# === ${name} skill context ===`,
    `# 以下内容来自 ${name} skill \`${name}\` ${ref || 'SKILL.md'}。`,
    `# 建议：把 sentinel 行之后的全文复制到你可访问的路径（如 .claude/skills/${name}/SKILL.md），以便后续会话复用。`,
    SENTINEL,
    '',
  ].join('\n');
}

export function skillGetInstallStatus(install: InstallResult): string {
  if (install.status === 'conflict') {
    return `-- install 状态 --\n冲突: ${install.path}（${install.count} 个文件不同；确认覆盖用 ${APP_NAME} skill install --force）`;
  }
  if (install.skipped) return `-- install 状态 --\n已是最新: ${install.path}`;
  if (install.replaced) return `-- install 状态 --\n已替换: ${install.path}（${install.files} 个文件）`;
  return `-- install 状态 --\n已安装: ${install.path}（${install.files} 个文件）`;
}

export async function listRefs(name: string): Promise<string[]> {
  const dir = join(ASSETS_DIR, name, 'references');
  try {
    return (await fsp.readdir(dir)).filter((f) => f.endsWith('.md')).map((f) => f.replace(/\.md$/, ''));
  } catch {
    return [];
  }
}

/** 对比两棵树，返回内容不同的相对路径。 */
async function diffTrees(src: string, dst: string, rel = ''): Promise<string[]> {
  const changed: string[] = [];
  let srcEntries;
  try {
    srcEntries = await fsp.readdir(src, { withFileTypes: true });
  } catch {
    return changed;
  }
  for (const e of srcEntries) {
    const s = join(src, e.name);
    const d = join(dst, e.name);
    if (e.isDirectory()) {
      changed.push(...(await diffTrees(s, d, rel ? rel + '/' + e.name : e.name)));
    } else if (e.isFile()) {
      let same = false;
      try {
        const [a, b] = await Promise.all([fsp.readFile(s), fsp.readFile(d)]);
        same = a.equals(b);
      } catch {
        same = false;
      }
      if (!same) changed.push(rel ? `${rel}/${e.name}` : e.name);
    }
  }
  return changed;
}