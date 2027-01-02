import details from '../content/models.json';
import type { ShipId } from '../content/ships.ts';
import { CANVAS_TAG, fromHalf, type Packed, unpackedModel } from '../model-format.ts';
import type { Rig } from './boat.ts';
import { CANVAS } from './boat.ts';
import type { Walk } from './crew.ts';
import { CLOTH, type Mesh, type Shade, type Spot, STRIDE, workshop } from './shape.ts';

export type ModelName = ShipId | 'man' | 'whale' | 'gull';
/** Anything above this is a photograph: the rest of the number is which one. */
export const PICTURED = 10;

interface Sail {
  readonly square: boolean;
  /** Metres ahead of the middle, and heights. */
  readonly x: number;
  readonly top: number;
  readonly foot: number;
  readonly half: number;
  readonly long: number;
  /** The lower and upper ends of a slanting yard. */
  readonly yard?: readonly [Spot, Spot];
}
interface Details extends Packed {
  /** Pixels along one side of each picture. */
  readonly side: number;
  readonly sails?: readonly Sail[];
  readonly walks?: readonly Walk[];
}
export const DETAILS = details as unknown as Readonly<Record<ModelName, Details>>;

export interface Loaded {
  readonly info: Details;
  /** In the same order as a mesh made by hand. */
  readonly corners: Float32Array;
  readonly tags: Uint8Array;
  readonly bones: Uint8Array;
  readonly near: Uint32Array;
  readonly far: Uint32Array;
  readonly pictures: ImageBitmap;
}
const files = import.meta.glob<string>('../assets/models/*', {
  query: '?url',
  import: 'default',
  eager: true,
});

/** Spreads a packed model out into corners. Garments are numbered in the first part of the colour of a person. */
export const spread = (info: Details, bytes: Uint8Array): Omit<Loaded, 'pictures'> => {
  const { places, normals, uvs, layers, tags, bones, near, far } = unpackedModel(info, bytes);
  const corners = new Float32Array(info.corners * STRIDE);
  for (let i = 0; i < info.corners; i++) {
    const at = i * STRIDE;
    for (let c = 0; c < 3; c++) {
      corners[at + c] = ((places[i * 3 + c] as number) / 32767) * info.reach;
      corners[at + 3 + c] = (normals[i * 3 + c] as number) / 127;
      corners[at + 6 + c] = 1;
    }
    corners[at + 9] = fromHalf(uvs[i * 2] as number);
    corners[at + 10] = fromHalf(uvs[i * 2 + 1] as number);
    const layer = layers[i] as number;
    corners[at + 11] = layer === 255 ? CLOTH : PICTURED + layer;
  }
  return { info, corners, tags, bones, near: new Uint32Array(near), far: new Uint32Array(far) };
};
export const fetchModel = async (name: ModelName): Promise<Loaded> => {
  const get = async (ending: string): Promise<Response> => {
    const answer = await fetch(files[`../assets/models/${name}.${ending}`] ?? '');
    if (!answer.ok || !answer.body) throw new Error('The model would not download');
    return answer;
  };
  const [shape, art] = await Promise.all([get('bin'), get('webp')]);
  const plain = (shape.body as ReadableStream<Uint8Array<ArrayBuffer>>).pipeThrough(
    new DecompressionStream('gzip'),
  );
  const [bytes, pictures] = await Promise.all([
    new Response(plain).arrayBuffer(),
    art.blob().then((blob) => createImageBitmap(blob)),
  ]);
  return { ...spread(DETAILS[name], new Uint8Array(bytes)), pictures };
};

const RAD = Math.PI / 180;
/** Square yards can be swung round only so far before they meet the shrouds. */
const FURTHEST = 42;
/** Sets a modelled ship's sails for the wind and the orders, and furls those not wanted. */
export const rigged = (model: Pick<Loaded, 'info' | 'corners' | 'tags' | 'near' | 'far'>, rig: Rig): Mesh => {
  const sails = model.info.sails ?? [];
  const from = ((rig.wind + 180) % 360) - 180;
  const brace = rig.anchored
    ? 0
    : Math.sign(from || 1) * Math.max(0, Math.min(FURTHEST, (180 - Math.abs(from)) * 0.42)) * RAD;
  const squares = sails.filter((s) => s.square);
  const highest = Math.max(...squares.map((s) => s.top));
  const lowest = Math.min(...sails.map((s) => s.foot));
  const set = sails.map((sail) => {
    if (rig.anchored) return false;
    // In a storm she runs under her smallest lower sail.
    if (rig.storm) return sails.length > 2 && sail === [...sails].sort((a, b) => a.top - b.top)[1];
    if (rig.canvas === 'easy' && squares.length > 2)
      return sail.top < highest - 0.1 && sail.foot > lowest - 0.01;
    return true;
  });
  const worn = 1 - Math.max(0, Math.min(1, rig.sails / 100));
  const weathered = 1 - 0.22 * Math.max(0, Math.min(1, (100 - rig.hull) / 100));
  const corners = model.corners.slice();
  for (let i = 0; i < model.tags.length; i++) {
    const tag = model.tags[i] as number;
    const at = i * STRIDE;
    const canvas = tag > CANVAS_TAG;
    const sail = sails[(canvas ? tag - CANVAS_TAG : tag) - 1];
    if (canvas) {
      const plain = corners[at + 11] === CLOTH;
      const stain =
        1 -
        0.3 * worn * (0.5 + 0.5 * Math.sin((corners[at + 9] as number) * 2.3 + (corners[at + 10] as number)));
      for (let c = 0; c < 3; c++) corners[at + 6 + c] = (plain ? (CANVAS[c] as number) : 1) * stain;
    } else for (let c = 0; c < 3; c++) corners[at + 6 + c] = weathered;
    if (!sail?.square || brace === 0) continue;
    const [s, c] = [Math.sin(brace), Math.cos(brace)];
    for (const [off, middle] of [
      [0, sail.x],
      [3, 0],
    ] as const) {
      const [x, z] = [(corners[at + off] as number) - middle, corners[at + off + 2] as number];
      corners[at + off] = middle + x * c - z * s;
      corners[at + off + 2] = x * s + z * c;
    }
  }
  const all = rig.far ? model.far : model.near;
  const kept: number[] = [];
  for (let i = 0; i < all.length; i += 3) {
    const tag = model.tags[all[i] as number] as number;
    if (tag > CANVAS_TAG && !set[tag - CANVAS_TAG - 1]) continue;
    // The pole along the foot of a sail is stowed with it.
    const hung = tag > 0 && tag < CANVAS_TAG && !set[tag - 1] ? sails[tag - 1] : undefined;
    const high = model.corners[(all[i] as number) * STRIDE + 1] as number;
    if (hung && Math.abs(high - hung.foot) < 0.5 && hung.top - hung.foot > 2) continue;
    kept.push(all[i] as number, all[i + 1] as number, all[i + 2] as number);
  }
  // Furled sails are rolled up along their yards.
  const shop = workshop(rig.far);
  const shade: Shade = [CANVAS[0] * 0.9, CANVAS[1] * 0.88, CANVAS[2] * 0.84];
  for (const [i, sail] of sails.entries()) {
    if (set[i]) continue;
    const upper = sails.some((s) => s !== sail && s.x === sail.x && Math.abs(s.foot - sail.top) < 1.2);
    if (sail.square && !(upper && sail.top < highest - 6)) {
      const [s, c] = [Math.sin(brace), Math.cos(brace)];
      const on = (z: number): Spot => [sail.x - z * s + 0.1, sail.top - 0.22, z * c];
      for (const side of [-1, 1]) shop.pole(on(0), on(side * sail.half * 0.9), 0.23, 0.11, shade, 9);
    }
    if (sail.yard) {
      const [low, high] = sail.yard;
      const half = [0, 1, 2].map(
        (c) => ((low[c] as number) + (high[c] as number)) / 2 + (c === 2 ? 0 : 0.03 * sail.long),
      ) as unknown as Spot;
      for (const end of [low, high]) shop.pole(half, end, 0.2, 0.06, shade, 9);
    }
  }
  const extra = shop.finished();
  const first = corners.length / STRIDE;
  const together = new Float32Array(corners.length + extra.corners.length);
  together.set(corners);
  together.set(extra.corners, corners.length);
  const triangles = new Uint32Array(kept.length + extra.triangles.length);
  triangles.set(kept);
  triangles.set(
    extra.triangles.map((i) => i + first),
    kept.length,
  );
  return { corners: together, triangles };
};
