import type { TextNode } from "@/core/stage/stageObject/entity/TextNode";
import { getTextSize } from "@/utils/font";
import { Vector } from "@graphif/data-structures";
import { Rectangle } from "@graphif/shapes";
import { findOpenTarget } from "./localPathTarget.js";

export interface OpenTargetInfo {
  target: string;
  label: string;
}

/** 链接字号相对节点正文的比例：比正文小一号，读起来是「附属信息」 */
export const OPEN_LINK_FONT_RATIO = 0.78;
/** 最小字号（世界坐标）。缩得太小时链接不该消失，但也要避免小到看不见 */
const MIN_LINK_FONT_SIZE = 12;
/** 与节点底边的间距（按内边距等比缩放） */
const LINK_GAP_RATIO = 0.35;

export interface OpenLinkLayout {
  info: OpenTargetInfo;
  /** 链接字号（世界坐标） */
  fontSize: number;
  /** 文本渲染锚点：左侧、垂直居中（renderText 的语义） */
  anchor: Vector;
  /** 世界坐标命中矩形 */
  rect: Rectangle;
}

/**
 * 计算文本节点下方那条「打开 xxx」链接的排版。
 *
 * 为什么不把链接画在节点内部：auto 节点的高度 = 文字 + 上下内边距，内部没有多余空间；
 * 画在节点下方既不动节点尺寸，也不会和双击进入编辑的手势抢区域——链接有自己的命中区。
 * 返回 null 表示这段文字不是本地绝对路径，不显示链接。
 */
export function getOpenLinkLayout(node: TextNode): OpenLinkLayout | null {
  const info = findOpenTarget(node.text);
  if (!info) return null;

  const fontSize = Math.max(MIN_LINK_FONT_SIZE, node.getFontSize() * OPEN_LINK_FONT_RATIO);
  const size = getTextSize(info.label, fontSize, node.fontFamily || undefined, node.fontWeight || undefined);
  const gap = Math.max(4, node.getPadding() * LINK_GAP_RATIO);
  const centerY = node.rectangle.bottom + gap + fontSize / 2;
  const anchor = new Vector(node.rectangle.left + node.getPadding(), centerY);
  const rect = new Rectangle(anchor.subtract(new Vector(0, fontSize / 2)), new Vector(size.x, fontSize));
  return { info, fontSize, anchor, rect };
}

/** 世界坐标点是否落在链接上；tolerance 用世界坐标（调用方按缩放换算） */
export function isPointInOpenLink(layout: OpenLinkLayout, worldPoint: Vector, tolerance = 0): boolean {
  const { rect } = layout;
  return (
    worldPoint.x >= rect.left - tolerance &&
    worldPoint.x <= rect.right + tolerance &&
    worldPoint.y >= rect.top - tolerance &&
    worldPoint.y <= rect.bottom + tolerance
  );
}