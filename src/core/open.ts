// 交给操作系统的两个动作：打开浏览器、在文件管理器里打开目录。
// 零业务语义，且刻意不抛错——打不开就算了，调用方已经打印了地址。
import { spawn } from 'node:child_process';

type Attempt = [string, string[]];

function attemptsFor(target: string): Attempt[] {
  const platform = process.platform;
  if (platform === 'win32') {
    return [['cmd', ['/c', 'start', '', target]]];
  }
  if (platform === 'darwin') {
    return [['open', [target]]];
  }
  // Linux / WSL：xdg-open 不一定有，逐个回退
  return [
    ['xdg-open', [target]],
    ['gio', ['open', target]],
    ['gnome-open', [target]],
    ['wslview', [target]],
  ];
}

function open(target: string): void {
  const attempts = attemptsFor(target);
  const tryAt = (index: number) => {
    const attempt = attempts[index];
    if (!attempt) return; // 全部失败：调用方已打印地址，静默
    const [command, args] = attempt;
    try {
      const child = spawn(command, args, { detached: true, stdio: 'ignore' });
      // 没有 error 监听器时，spawn 失败会变成未捕获异常，把 serve 进程打崩。
      child.once('error', () => tryAt(index + 1));
      child.once('spawn', () => {
        try {
          child.unref();
        } catch {
          // ignore
        }
      });
    } catch {
      tryAt(index + 1);
    }
  };
  tryAt(0);
}

export function openBrowser(url: string): void {
  open(url);
}

export function openPath(dir: string): void {
  open(dir);
}