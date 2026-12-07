// 多文件 JSON store：保持迁移前的 `<storeDir>/<name>.json` 布局（session / recent /
// canvas-active / inject-queue / project-settings 各自一个文件，CLI 与服务端共享）。
//
// 设计要点：
// - 原子写（临时文件 + rename），进程中断不会留下半个文件；
// - 进程内缓存 + mtime 失效：另一进程（CLI / server）改写后，这边下次读能立刻看到；
// - 不引入额外依赖（node:fs 就够）。
import { existsSync } from 'node:fs';
import fsp from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { storeDirFromEnv } from './paths.js';

export type StoreData = Record<string, unknown>;

export class FileStore<T extends StoreData = StoreData> {
  private data: T = {} as T;
  private cacheMtime = -1;
  private loaded = false;

  constructor(private readonly file: string) {}

  private async ensureLoaded(): Promise<void> {
    try {
      const st = await fsp.stat(this.file);
      if (this.loaded && this.cacheMtime === st.mtimeMs) return;
      const raw = await fsp.readFile(this.file, 'utf8');
      this.data = JSON.parse(raw) as T;
      this.cacheMtime = st.mtimeMs;
      this.loaded = true;
    } catch {
      if (!this.loaded) {
        this.data = {} as T;
        this.loaded = true;
      }
      this.cacheMtime = -1;
    }
  }

  async get<K extends keyof T & string>(key: K): Promise<T[K] | undefined> {
    await this.ensureLoaded();
    return this.data[key];
  }

  async set<K extends keyof T & string>(key: K, value: T[K]): Promise<void> {
    await this.ensureLoaded();
    this.data[key] = value;
    await this.persist();
  }

  async delete<K extends keyof T & string>(key: K): Promise<void> {
    await this.ensureLoaded();
    delete this.data[key];
    await this.persist();
  }

  async entries(): Promise<[string, unknown][]> {
    await this.ensureLoaded();
    return Object.entries(this.data);
  }

  async save(): Promise<void> {
    await this.ensureLoaded();
    await this.persist();
  }

  private async persist(): Promise<void> {
    await fsp.mkdir(dirname(this.file), { recursive: true });
    const tmp = this.file + '.tmp';
    await fsp.writeFile(tmp, JSON.stringify(this.data, null, 2), 'utf8');
    await fsp.rename(tmp, this.file);
    try {
      this.cacheMtime = (await fsp.stat(this.file)).mtimeMs;
    } catch {
      this.cacheMtime = -1;
    }
  }
}

/** 按文件名打开一个 store（目录来自 NX_PG_STORE_DIR / NX_PG_STORE，默认仓库根 .nx-pg-store）。 */
export async function createStore<T extends StoreData = StoreData>(name: string): Promise<FileStore<T>> {
  const dir = storeDirFromEnv();
  if (!existsSync(dir)) await fsp.mkdir(dir, { recursive: true });
  return new FileStore<T>(resolve(dir, name));
}

/** 多文件 store 的管理器：注入 action 的依赖（this.deps.get('store')）。 */
export class StoreManager {
  open<T extends StoreData = StoreData>(name: string): Promise<FileStore<T>> {
    return createStore<T>(name);
  }
}

export const store = new StoreManager();

export function storePath(): string {
  return storeDirFromEnv();
}