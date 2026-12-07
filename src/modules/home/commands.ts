// 命令表：CLI 命令 ↔ HTTP 路由的对照（动态 import 避免 registry ↔ cli 循环）。
export async function commandTable() {
  const { cliApp } = await import('../../runtime/cli.js');
  const { commandEntry } = await import('../../runtime/help.js');
  return cliApp.commands.map(commandEntry);
}