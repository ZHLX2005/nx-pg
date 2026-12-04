import { isTauri as isTauriRuntime } from "@tauri-apps/api/core";
import { sep as sepValue } from "@tauri-apps/api/path";
import { URI } from "vscode-uri";

// Web 版：sep 直接是常量字符串，原项目用 isTauri() 三态判定在 nx-pg 不适用。
export class Path {
  private readonly path: string;
  static sep = "/";

  constructor(path: string);
  constructor(uri: URI);
  constructor(pathOrUri: string | URI) {
    if (typeof pathOrUri === "string") {
      this.path = pathOrUri;
    } else {
      this.path = pathOrUri.fsPath;
    }
  }

  get parent() {
    // 同时识别 `\` 与 `/`：web 版 Path.sep 固定为 "/"，但 fsPath 来自真实文件系统
    // （Windows 下是反斜杠），只按 "/" 切会把整条路径当成一个名字。
    const idx = Math.max(this.path.lastIndexOf("/"), this.path.lastIndexOf("\\"));
    return new Path(idx > 0 ? this.path.slice(0, idx) : this.path);
  }
  get name() {
    const parts = this.path.split(/[\\/]/);
    return parts[parts.length - 1];
  }
  get ext() {
    const parts = this.path.split(".");
    if (parts.length > 1) {
      return parts[parts.length - 1];
    } else {
      return "";
    }
  }
  get nameWithoutExt() {
    const parts = this.name.split(".");
    if (parts.length > 1) {
      parts.pop();
    }
    return parts.join(".");
  }
  join(path: string) {
    return new Path(this.path + Path.sep + path);
  }
  toUri() {
    return URI.file(this.path);
  }
  toString() {
    return this.path;
  }
}
