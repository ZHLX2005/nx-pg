import type { TextNode } from "@/core/stage/stageObject/entity/TextNode";
import { getTextSize } from "@/utils/font";
import { findTextNodeAction } from "@/utils/textNodeAction.js";
import { Vector } from "@graphif/data-structures";
import { Rectangle } from "@graphif/shapes";

/** 动作条字号相对正文的比例：对齐 project-graph 的 UrlNode（URL 字号是标题的一半） */
export const ACTION_FONT_RATIO = 0.5;

export type TextNodeAction =
  | { kind: "open"; target: string; label: string }
  | { kind: "exec"; command: string; label: string };

/** 节点文字里识别出的第一条动作；没有则为 null */
export function getTextNodeAction(node: TextNode): TextNodeAction | null {
  return findTextNodeAction(node.text) as TextNodeAction | null;
}

/**
 * 动作条（节点底部可双击的区域）的世界坐标矩形。
 * 高度已由 TextNode 算进 collisionBox，所以双击这里命中的是节点本身，不会穿透到空白画布。
 */
export function getActionStripRect(node: TextNode): Rectangle | null {
  const height = node.getActionStripHeight();
  if (height <= 0) return null;
  const rect = node.rectangle;
  return new Rectangle(new Vector(rect.left, rect.bottom - height), new Vector(rect.size.x, height));
}

/** 动作条里的字号（世界坐标） */
export function getActionFontSize(node: TextNode): number {
  return Math.max(10, node.getFontSize() * ACTION_FONT_RATIO);
}

/** 动作条文字的渲染锚点：左侧、垂直居中（renderText 的语义） */
export function getActionTextAnchor(node: TextNode): Vector | null {
  const rect = getActionStripRect(node);
  if (!rect) return null;
  return new Vector(rect.left + node.getPadding(), rect.center.y);
}

/** 动作条要显示的目标：命令显示命令本身，路径 / 网址显示目标 */
export function getActionDisplayText(action: TextNodeAction): string {
  return action.kind === "exec" ? action.command : action.target;
}

/** 按节点可用宽度截断动作文字（超宽时末尾加 …） */
export function fitActionText(node: TextNode, action: TextNodeAction): string {
  const fontFamily = node.fontFamily || undefined;
  const fontWeight = node.fontWeight || undefined;
  const fontSize = getActionFontSize(node);
  const maxWidth = Math.max(20, node.rectangle.size.x - node.getPadding() * 2);
  const full = getActionDisplayText(action);
  if (getTextSize(full, fontSize, fontFamily, fontWeight).x <= maxWidth) return full;

  let lo = 0;
  let hi = full.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    const candidate = `${full.slice(0, mid)}…`;
    if (getTextSize(candidate, fontSize, fontFamily, fontWeight).x <= maxWidth) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return lo > 0 ? `${full.slice(0, lo)}…` : "…";
}

/** 世界坐标点是否落在动作条上；tolerance 用世界坐标（调用方按缩放换算） */
export function isPointInActionStrip(node: TextNode, worldPoint: Vector, tolerance = 0): boolean {
  const rect = getActionStripRect(node);
  if (!rect) return false;
  return (
    worldPoint.x >= rect.left - tolerance &&
    worldPoint.x <= rect.right + tolerance &&
    worldPoint.y >= rect.top - tolerance &&
    worldPoint.y <= rect.bottom + tolerance
  );
}