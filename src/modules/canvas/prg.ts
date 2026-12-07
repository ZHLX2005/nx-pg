// 树 → .prg 字节（zip + msgpack）。
import { encode } from '@msgpack/msgpack';
import { Uint8ArrayReader, Uint8ArrayWriter, ZipWriter } from '@zip.js/zip.js';
import { badInput } from '../../core/errors/index.js';

export const PRG_VERSION = '2.7.0';

const RATES = {
  lr: { source: { x: 0.99, y: 0.5 }, target: { x: 0.01, y: 0.5 } },
  tb: { source: { x: 0.5, y: 0.99 }, target: { x: 0.5, y: 0.01 } },
};

export interface PrgNode {
  text: string;
  w: number;
  h: number;
  x: number;
  y: number;
}

function textNodeJson(uuid: string, text: string, x: number, y: number, w: number, h: number) {
  return {
    _: 'TextNode',
    uuid,
    text,
    details: [],
    collisionBox: {
      _: 'CollisionBox',
      shapes: [
        {
          _: 'Rectangle',
          location: { _: 'Vector', x, y },
          size: { _: 'Vector', x: w, y: h },
        },
      ],
    },
    color: { _: 'Color', r: 0, g: 0, b: 0, a: 0 },
    fontScaleLevel: 0,
    sizeAdjust: 'auto',
    fontFamily: '',
    fontWeight: '',
    borderStyle: 'solid',
  };
}

export async function buildPrgBytes(
  nodes: PrgNode[],
  edges: [number, number][],
  dir: 'lr' | 'tb' = 'lr',
): Promise<Uint8Array> {
  if (!Array.isArray(nodes) || !nodes.length) throw badInput('节点为空');
  const rates = RATES[dir] || RATES.lr;

  const stage: unknown[] = [];
  nodes.forEach((n) => {
    stage.push(textNodeJson(crypto.randomUUID(), n.text, n.x, n.y, n.w, n.h));
  });
  for (const [p, c] of edges) {
    if (!(p >= 0 && p < nodes.length && c >= 0 && c < nodes.length)) {
      throw badInput(`边越界: ${p} -> ${c}`);
    }
    stage.push({
      _: 'LineEdge',
      uuid: crypto.randomUUID(),
      associationList: [{ $: `/${p}` }, { $: `/${c}` }],
      text: '',
      color: { _: 'Color', r: 0, g: 0, b: 0, a: 0 },
      sourceRectangleRate: { _: 'Vector', x: rates.source.x, y: rates.source.y },
      targetRectangleRate: { _: 'Vector', x: rates.target.x, y: rates.target.y },
      lineType: 'solid',
      arrowType: 'default',
    });
  }

  const u8 = (obj: unknown) => new Uint8ArrayReader(encode(obj));
  const destination = new Uint8ArrayWriter();
  const writer = new ZipWriter(destination);
  writer.add('stage.msgpack', u8(stage), { level: 0 });
  writer.add('tags.msgpack', u8([]), { level: 0 });
  writer.add('reference.msgpack', u8({ sections: {}, files: [] }), { level: 0 });
  writer.add('metadata.msgpack', u8({ version: PRG_VERSION }), { level: 0 });
  await writer.close();
  return (await destination.getData()) as Uint8Array;
}