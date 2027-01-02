/**
 * Makes src/assets/models from other people's 3D models: see docs/src/content/docs/reference/credits.md.
 * Usage: node tools/fetch-models.ts [folder of .glb files]. They are downloaded into it if they are not there.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { CANVAS_TAG, type Packed, packed, toHalf } from '../src/model-format.ts';
import { type Model, readGlb } from './glb.ts';

const AGENT = { headers: { 'User-Agent': 'asset-fetch' } };
const STORE = 'https://huggingface.co/datasets/allenai/objaverse/resolve/main/';
const folder = process.argv[2] ?? join(tmpdir(), 'models');
mkdirSync(folder, { recursive: true });
let paths: Record<string, string> | undefined;
/** The licence is read from the file itself, because the list it came from is sometimes wrong. */
const fetched = async (id: string): Promise<Model> => {
  const file = join(folder, `${id.slice(0, 8)}.glb`);
  if (!existsSync(file)) {
    paths ??= JSON.parse(
      gunzipSync(await (await fetch(`${STORE}object-paths.json.gz`, AGENT)).bytes()).toString(),
    ) as Record<string, string>;
    writeFileSync(file, await (await fetch(STORE + paths[id], AGENT)).bytes());
  }
  const model = readGlb(file);
  const { title, author, license } = model.gltf.asset.extras ?? {};
  if (!license || !/^CC(0|-BY-4\.0)\b/.test(license)) throw new Error(`${title} may not be used: ${license}`);
  console.log(`${title}, by ${author}, ${license}`);
  return model;
};

interface Corner {
  readonly place: readonly [number, number, number];
  readonly normal: readonly [number, number, number];
  readonly uv: readonly [number, number];
  readonly layer: number;
  readonly tag: number;
  readonly bones: readonly [number, number, number];
}
/** A heap of triangles, three corners each. */
type Heap = Corner[];
interface Lot {
  readonly corners: Heap;
  /** The share of triangles to keep, near and far. */
  readonly keep: number;
  readonly far: number;
  /** Ropes and the like, whose seams nobody will see. */
  readonly fine?: boolean;
}

await MeshoptSimplifier.ready;
const SIDE = 1024;
const details: Record<string, unknown> = {};
const write = async (
  name: string,
  lots: readonly Lot[],
  pictures: readonly (Uint8Array | readonly number[])[],
  more: object,
  side = SIDE,
): Promise<void> => {
  const unique: Corner[] = [];
  const near: number[] = [];
  const far: number[] = [];
  for (const { corners, keep, far: least, fine } of lots) {
    const known = new Map<string, number>();
    const own: Corner[] = [];
    const list = Uint32Array.from(corners, (corner) => {
      const key = [
        ...corner.place.map((n) => n.toFixed(3)),
        ...(fine ? [] : corner.normal.map((n) => n.toFixed(1))),
        ...(fine ? [] : corner.uv.map((n) => n.toFixed(3))),
        corner.layer,
        corner.tag,
      ].join();
      const at = known.get(key) ?? own.push(corner) - 1;
      known.set(key, at);
      return at;
    });
    const places = Float32Array.from(own.flatMap((c) => c.place));
    const cut = (share: number, error: number, loose: boolean) => {
      const wanted = Math.ceil((list.length / 3) * share) * 3;
      return share >= 1
        ? list
        : loose
          ? MeshoptSimplifier.simplifySloppy(list, places, 3, null, wanted, error)[0]
          : MeshoptSimplifier.simplify(list, places, 3, wanted, error, fine ? ['Prune'] : [])[0];
    };
    const [a, b] = [cut(keep, 0.01, false), cut(least, 0.3, least < 0.2 && !fine)];
    // Only corners that are still used are kept.
    const order = new Map<number, number>();
    const put = (i: number): number => {
      const have = order.get(i);
      if (have !== undefined) return have;
      const at = unique.push(own[i] as Corner) - 1;
      order.set(i, at);
      return at;
    };
    for (const i of a) near.push(put(i));
    for (const i of b) far.push(put(i));
  }
  if (unique.length > 65535) throw new Error(`${name} has ${unique.length} corners, which is too many`);
  const reach = Math.max(...unique.map((c) => Math.max(...c.place.map(Math.abs))));
  const info: Packed = {
    corners: unique.length,
    near: near.length,
    far: far.length,
    reach,
    layers: pictures.length,
  };
  const bytes = packed(info, {
    places: Int16Array.from(unique.flatMap((c) => c.place.map((n) => Math.round((n / reach) * 32767)))),
    normals: Int8Array.from(unique.flatMap((c) => c.normal.map((n) => Math.round(n * 127)))),
    uvs: Uint16Array.from(unique.flatMap((c) => c.uv.map(toHalf))),
    layers: Uint8Array.from(unique.map((c) => c.layer)),
    tags: Uint8Array.from(unique.map((c) => c.tag)),
    bones: Uint8Array.from(unique.flatMap((c) => c.bones)),
    near: Uint16Array.from(near),
    far: Uint16Array.from(far),
  });
  const small = gzipSync(bytes, { level: 9 });
  writeFileSync(`src/assets/models/${name}.bin`, small);
  const tiles = await Promise.all(
    pictures.map(async (picture, i) => ({
      input: await (picture instanceof Uint8Array
        ? sharp(picture).resize(side, side, { fit: 'fill' }).removeAlpha()
        : sharp({
            create: {
              width: side,
              height: side,
              channels: 3,
              background: { r: picture[0] ?? 0, g: picture[1] ?? 0, b: picture[2] ?? 0 },
            },
          })
      )
        .png()
        .toBuffer(),
      left: 0,
      top: i * side,
    })),
  );
  const { size } = await sharp({
    create: { width: side, height: side * pictures.length, channels: 3, background: '#000' },
  })
    .composite(tiles)
    .webp({ quality: 80, effort: 6 })
    .toFile(`src/assets/models/${name}.webp`);
  details[name] = { ...info, reach: Number(reach.toFixed(4)), side, ...more };
  console.log(
    `  ${name}: ${unique.length} corners, ${near.length / 3} triangles, ${far.length / 3} far, ${Math.round(small.length / 1024)} + ${Math.round(size / 1024)} KB`,
  );
};

/** Groups of triangles that share corners. */
const pieces = (heap: Heap): readonly Heap[] => {
  const parent = new Map<string, string>();
  const root = (key: string): string => {
    let at = key;
    while (parent.get(at) !== at) {
      const up = parent.get(at) as string;
      parent.set(at, parent.get(up) as string);
      at = parent.get(at) as string;
    }
    return at;
  };
  const keyOf = ({ place }: Corner) => place.map((n) => n.toFixed(3)).join();
  const keys = heap.map(keyOf);
  for (const key of keys) if (!parent.has(key)) parent.set(key, key);
  for (let i = 0; i < keys.length; i += 3)
    for (const j of [1, 2]) parent.set(root(keys[i + j] as string), root(keys[i] as string));
  const groups = new Map<string, Heap>();
  for (let i = 0; i < heap.length; i += 3) {
    const at = root(keys[i] as string);
    const group = groups.get(at) ?? [];
    groups.set(at, group);
    group.push(heap[i] as Corner, heap[i + 1] as Corner, heap[i + 2] as Corner);
  }
  return [...groups.values()];
};
const boxOf = (heap: Heap) => {
  const ends = (i: 0 | 1 | 2) => {
    let [low, high] = [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
    for (const { place } of heap) [low, high] = [Math.min(low, place[i]), Math.max(high, place[i])];
    return [low, high] as const;
  };
  return { x: ends(0), y: ends(1), z: ends(2) };
};

interface ShipSpec {
  readonly id: string;
  /** Metres to one unit, the middle of the ship at the waterline in the file's own units, and whether its bow is along z. */
  readonly scale: number;
  readonly middle: readonly [number, number, number];
  readonly alongZ: boolean;
  readonly skip?: RegExp;
  readonly skipMaterials?: readonly number[];
  /** A box, in metres forward, up and to starboard, whose whole contents are left out. */
  readonly without?: readonly (readonly [number, number])[];
  readonly sails: (name: string, material: number) => boolean;
  /** Whether the sails keep the picture painted on them. */
  readonly painted: boolean;
  /** Parts that people can walk on, and parts to cut down the most. */
  readonly floor: (name: string, material: number) => boolean;
  /** The share of the triangles of fine parts to keep. */
  readonly ropes: number;
  readonly fine: (name: string, material: number) => boolean;
}
const SHIPS: Readonly<Record<string, ShipSpec>> = {
  plain: {
    id: 'c9819a0e8a57429f888b74978219fb7a',
    scale: 0.0965,
    middle: [-7.4, 9.5, -8],
    alongZ: true,
    // A steering wheel would not be invented for two hundred years.
    skip: /^(Wheel|Box007)/,
    sails: (_, material) => material === 4,
    painted: false,
    floor: (name) => /Deck|Hatch|Hull_lo/.test(name),
    ropes: 0.25,
    fine: (name) => /Rope|Rigging_|Pulley/.test(name),
  },
  roomy: {
    id: '0bd121e689a84746af1a89df4f658965',
    scale: 2.15,
    middle: [0.25, 1.12, 0],
    alongZ: false,
    sails: (_, material) => material === 4,
    painted: true,
    floor: (_, material) => material === 5 || material === 2,
    ropes: 0.5,
    fine: (_, material) => material === 1,
  },
  quick: {
    id: '11ad3b320ee74185ae4ba26ddc910b52',
    scale: 1.62,
    middle: [0, 1.25, 0.4],
    alongZ: true,
    // The flag is the Spain of today.
    skipMaterials: [7],
    // Her steering wheel.
    without: [
      [-5.6, -4.85],
      [2.3, 4.4],
      [-0.75, 0.75],
    ],
    sails: (_, material) => material === 6,
    painted: false,
    floor: (_, material) => material < 2,
    ropes: 0.25,
    fine: (_, material) => material === 5 || material === 2,
  },
  old: {
    id: '4b4d85651cde46478fc70177d30be296',
    scale: 0.44,
    middle: [0, 4.1, 0.5],
    alongZ: true,
    skip: /^(Vela|Gavia).*\.00\d/,
    sails: (name) => /^(Vela|Gavia)/.test(name),
    painted: false,
    floor: (name) => /Cubierta|Casco|Suelo|Castillo|Plane/i.test(name),
    ropes: 1,
    fine: () => false,
  },
};

const CELL = 0.25;
/** Strips of clear deck that somebody can walk along. */
const walksOn = (floor: Heap, solid: Heap) => {
  const box = boxOf(floor);
  const [wide, high] = [Math.ceil((box.x[1] - box.x[0]) / CELL), Math.ceil((box.z[1] - box.z[0]) / CELL)];
  const tops = (heap: Heap): Float32Array => {
    const grid = new Float32Array(wide * high).fill(Number.NEGATIVE_INFINITY);
    for (let i = 0; i < heap.length; i += 3) {
      const [a, b, c] = [heap[i], heap[i + 1], heap[i + 2]].map((k) => (k as Corner).place) as [
        Corner['place'],
        Corner['place'],
        Corner['place'],
      ];
      const area = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]);
      const slope = Math.hypot(
        (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]),
        (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]),
      );
      if (Math.abs(area) < 1e-9 || slope > Math.abs(area) * 0.35) continue;
      const cols = [a, b, c].map((p) => (p[0] - box.x[0]) / CELL - 0.5);
      const rows = [a, b, c].map((p) => (p[2] - box.z[0]) / CELL - 0.5);
      for (let r = Math.max(0, Math.ceil(Math.min(...rows))); r <= Math.min(high - 1, Math.max(...rows)); r++)
        for (
          let q = Math.max(0, Math.ceil(Math.min(...cols)));
          q <= Math.min(wide - 1, Math.max(...cols));
          q++
        ) {
          const [x, z] = [box.x[0] + (q + 0.5) * CELL, box.z[0] + (r + 0.5) * CELL];
          const u = ((x - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (z - a[2])) / area;
          const v = ((b[0] - a[0]) * (z - a[2]) - (x - a[0]) * (b[2] - a[2])) / area;
          if (u < -0.001 || v < -0.001 || u + v > 1.001) continue;
          const y = a[1] + u * (b[1] - a[1]) + v * (c[1] - a[1]);
          grid[r * wide + q] = Math.max(grid[r * wide + q] as number, y);
        }
    }
    return grid;
  };
  const deck = tops(floor);
  /** Squares with something in the way between a person's shins and the top of their head. */
  const blocked = new Uint8Array(wide * high);
  for (let i = 0; i < solid.length; i += 3) {
    const [a, b, c] = [solid[i], solid[i + 1], solid[i + 2]].map((k) => (k as Corner).place) as [
      Corner['place'],
      Corner['place'],
      Corner['place'],
    ];
    const long = Math.max(
      ...[0, 1, 2].map(
        (k) => Math.max(a[k] ?? 0, b[k] ?? 0, c[k] ?? 0) - Math.min(a[k] ?? 0, b[k] ?? 0, c[k] ?? 0),
      ),
    );
    const steps = Math.min(60, Math.ceil(long / 0.12) + 1);
    for (let u = 0; u <= steps; u++)
      for (let v = 0; v <= steps - u; v++) {
        const [s, t] = [u / steps, v / steps];
        const on = (k: 0 | 1 | 2) => a[k] + (b[k] - a[k]) * s + (c[k] - a[k]) * t;
        const [q, r] = [Math.floor((on(0) - box.x[0]) / CELL), Math.floor((on(2) - box.z[0]) / CELL)];
        if (q < 0 || r < 0 || q >= wide || r >= high) continue;
        const over = on(1) - (deck[r * wide + q] as number);
        if (over > 0.28 && over < 1.75) blocked[r * wide + q] = 1;
      }
  }
  const at = (q: number, r: number): number =>
    q >= 0 && r >= 0 && q < wide && r < high ? (deck[r * wide + q] as number) : Number.NEGATIVE_INFINITY;
  const clear = (q: number, r: number): boolean => {
    const y = at(q, r);
    if (!Number.isFinite(y)) return false;
    return [-1, 0, 1].every((i) =>
      [-1, 0, 1].every((j) => Math.abs(at(q + i, r + j) - y) < 0.22 && !blocked[(r + j) * wide + q + i]),
    );
  };
  const spots: (readonly [number, number])[] = [];
  for (let r = 0; r < high; r++) for (let q = 0; q < wide; q++) if (clear(q, r)) spots.push([q, r]);
  const open = new Set(spots.map(String));
  const joined = (a: readonly [number, number], b: readonly [number, number]): boolean => {
    const steps = Math.ceil(Math.hypot(a[0] - b[0], a[1] - b[1]) * 2);
    for (let i = 0; i <= steps; i++) {
      const t = i / Math.max(1, steps);
      const key = [Math.round(a[0] + (b[0] - a[0]) * t), Math.round(a[1] + (b[1] - a[1]) * t)];
      if (!open.has(String(key))) return false;
    }
    return true;
  };
  const metres = ([q, r]: readonly [number, number]) =>
    [box.x[0] + (q + 0.5) * CELL, at(q, r), box.z[0] + (r + 0.5) * CELL].map((n) => Number(n.toFixed(2)));
  const walks: number[][] = [];
  const taken: (readonly [number, number])[] = [];
  const apart = (a: readonly [number, number]) =>
    taken.every((b) => Math.hypot(a[0] - b[0], a[1] - b[1]) * CELL > 0.95);
  // The longest clear strips come first, and no two start or end in the same place.
  const ways = spots
    .flatMap((a, i) =>
      spots
        .slice(i + 1)
        .filter((b) => {
          const far = Math.hypot(a[0] - b[0], a[1] - b[1]) * CELL;
          return far > 1.2 && far < 5 && (a[0] + a[1] + b[0] * 3 + b[1]) % 3 === 0;
        })
        .map((b) => {
          const [along, across] = [Math.abs(a[0] - b[0]) * CELL, Math.abs(a[1] - b[1]) * CELL];
          return { a, b, cost: Math.abs(Math.hypot(along, across) - 3.2) + (across > along ? 1 : 0) };
        }),
    )
    .sort((p, q) => p.cost - q.cost);
  for (const { a, b } of ways) {
    if (walks.length >= 14) break;
    if (!apart(a) || !apart(b) || !joined(a, b)) continue;
    taken.push(a, b);
    walks.push([...metres(a), ...metres(b)]);
  }
  for (const a of spots)
    if (walks.length < 14 && apart(a)) {
      taken.push(a);
      walks.push([...metres(a), ...metres(a)]);
    }
  return walks;
};

mkdirSync('src/assets/models', { recursive: true });
const layersOf = (model: Model): readonly (Uint8Array | readonly number[])[] =>
  (model.gltf.materials ?? []).map(
    (_, i) =>
      model.picture(i) ??
      model
        .shade(i)
        .slice(0, 3)
        .map((n) => Math.max(18, n * 255)),
  );
const cornersOf = (
  part: Model['parts'][number],
  turn: (p: readonly [number, number, number], flat: boolean) => readonly [number, number, number],
): Heap =>
  Array.from(part.triangles, (i): Corner => {
    const three = (from: Float32Array) =>
      [from[i * 3] ?? 0, from[i * 3 + 1] ?? 0, from[i * 3 + 2] ?? 0] as const;
    return {
      place: turn(three(part.places), false),
      normal: turn(three(part.normals), true),
      uv: [part.uvs[i * 2] ?? 0, part.uvs[i * 2 + 1] ?? 0],
      layer: part.material,
      tag: 0,
      bones: [0, 0, 255],
    };
  });
/** Brings a picture that repeats many times back to the start, piece by piece. */
const wound = (heap: Heap): Heap => {
  const low = [0, 1].map((i) => Math.floor(Math.min(...heap.map((c) => c.uv[i as 0 | 1]))));
  return heap.map((c) => ({ ...c, uv: [c.uv[0] - (low[0] ?? 0), c.uv[1] - (low[1] ?? 0)] }));
};

for (const [name, spec] of Object.entries(SHIPS)) {
  const model = await fetched(spec.id);
  const turn = (p: readonly [number, number, number], flat: boolean): readonly [number, number, number] => {
    const [x, y, z] = flat
      ? p
      : ([0, 1, 2].map((i) => ((p[i] ?? 0) - (spec.middle[i] ?? 0)) * spec.scale) as [
          number,
          number,
          number,
        ]);
    return spec.alongZ ? [z, y, -x] : [x, y, z];
  };
  const kept = model.parts.filter(
    (p) => !spec.skip?.test(p.name) && !spec.skipMaterials?.includes(p.material),
  );
  const wanted = (piece: Heap): boolean => {
    const { x, y, z } = boxOf(piece);
    return !spec.without?.every(
      ([low, high], i) => ([x, y, z][i]?.[0] ?? 0) > low && ([x, y, z][i]?.[1] ?? 0) < high,
    );
  };
  const canvas = kept.filter((p) => spec.sails(p.name, p.material)).flatMap((p) => cornersOf(p, turn));
  const rest = kept
    .filter((p) => !spec.sails(p.name, p.material))
    .map((p) => ({
      fine: spec.fine(p.name, p.material),
      floor: spec.floor(p.name, p.material),
      pieces: pieces(cornersOf(p, turn)).filter(wanted).map(wound),
    }));
  // Pieces of one sail that lie together count as one.
  const sails: { heap: Heap; box: ReturnType<typeof boxOf> }[] = [];
  const over = (a: readonly [number, number], b: readonly [number, number]) =>
    Math.min(a[1], b[1]) - Math.max(a[0], b[0]) > 0.7 * Math.max(a[1] - a[0], b[1] - b[0], 0.1);
  for (const piece of [...pieces(canvas)].sort((a, b) => b.length - a.length)) {
    const box = boxOf(piece);
    const same = sails.find((s) => over(s.box.y, box.y) && over(s.box.z, box.z) && over(s.box.x, box.x));
    if (same) {
      same.heap.push(...piece);
      same.box = boxOf(same.heap);
    } else sails.push({ heap: [...piece], box });
  }
  const real = sails.filter(
    ({ box }) => Math.hypot(box.y[1] - box.y[0], box.x[1] - box.x[0], box.z[1] - box.z[0]) > 1.5,
  );
  /** The corner furthest forward, or highest. */
  const furthest = (heap: Heap, way: 0 | 1) =>
    heap.reduce((a, b) => (b.place[way] > a.place[way] ? b : a)).place.map((n) => Number(n.toFixed(2)));
  const info = real.map(({ heap, box }) => {
    const square = box.z[1] - box.z[0] > 1.2 * (box.x[1] - box.x[0]);
    const head = heap.filter((c) => c.place[1] > box.y[1] - 0.12 * (box.y[1] - box.y[0]));
    const x = head.reduce((sum, c) => sum + c.place[0], 0) / head.length;
    return {
      square,
      x: Number(x.toFixed(2)),
      top: Number(box.y[1].toFixed(2)),
      foot: Number(box.y[0].toFixed(2)),
      half: Number(((box.z[1] - box.z[0]) / 2).toFixed(2)),
      long: Number((box.x[1] - box.x[0]).toFixed(2)),
      ...(square ? {} : { yard: [furthest(heap, 0), furthest(heap, 1)] }),
    };
  });
  // A sail made of strips, or set above another, turns with the same mast.
  const order = [...info].sort((a, b) => b.top - a.top);
  for (const sail of order) {
    const above = order.find(
      (s) =>
        s !== sail &&
        s.square &&
        sail.square &&
        Math.abs(s.foot - sail.top) < 1.2 &&
        Math.abs(s.x - sail.x) < 5 &&
        s.half / sail.half < 1.4 &&
        sail.half / s.half < 1.4,
    );
    if (above && order.indexOf(above) < order.indexOf(sail)) sail.x = above.x;
  }
  const lots: Lot[] = [];
  for (const [k, { heap, box }] of real.entries()) {
    const sized = info[k] as (typeof info)[number];
    const wide = sized.square ? sized.half * 2 : sized.long;
    lots.push({
      corners: heap.map((c) => ({
        ...c,
        tag: CANVAS_TAG + k + 1,
        uv: spec.painted
          ? c.uv
          : sized.square
            ? [(c.place[2] / wide + 0.5) * wide * 1.2, box.y[1] - c.place[1]]
            : [c.place[0], box.y[1] - c.place[1]],
        // A layer of its own means plain cloth, which the shader weaves.
        layer: spec.painted ? c.layer : 255,
      })),
      keep: 1,
      far: 0.3,
    });
  }
  /** The sail whose yard a piece is, or is fastened along. */
  const yardOf = (heap: Heap): number => {
    const box = boxOf(heap);
    const middle = [box.x, box.y, box.z].map(([a, b]) => (a + b) / 2) as [number, number, number];
    const size = Math.max(...[box.x, box.y, box.z].map(([a, b]) => b - a));
    // Blocks and short ends of rope that hang on a yard, clear of the mast.
    const hung = info.findIndex(
      (s) =>
        s.square &&
        size < 1.6 &&
        Math.abs(middle[2]) > 0.5 &&
        Math.abs(middle[2]) < s.half * 1.25 &&
        Math.abs(middle[1] - s.top) < 1.3 &&
        Math.abs(middle[0] - s.x) < 1.3,
    );
    if (hung >= 0) return hung;
    return info.findIndex(
      (s) =>
        s.square &&
        box.z[1] - box.z[0] > s.half * 0.8 &&
        box.y[1] - box.y[0] < 0.9 &&
        Math.abs(box.z[1] + box.z[0]) < s.half * 0.5 &&
        (Math.abs((box.y[0] + box.y[1]) / 2 - s.top) < 1 ||
          Math.abs((box.y[0] + box.y[1]) / 2 - s.foot) < 0.5) &&
        Math.abs((box.x[0] + box.x[1]) / 2 - s.x) < 1.6,
    );
  };
  for (const { fine, pieces: all } of rest) {
    const heaps = new Map<number, Heap>();
    for (const piece of all) {
      const tag = yardOf(piece) + 1;
      // Scraps of rope that nothing holds up would hang in the air when the yards turn.
      const { x, y, z } = boxOf(piece);
      if (
        fine &&
        tag === 0 &&
        piece.length < 100 &&
        y[0] > 6 &&
        Math.max(x[1] - x[0], y[1] - y[0], z[1] - z[0]) < 1.3 &&
        Math.max(Math.abs(z[0]), Math.abs(z[1])) > 0.5
      )
        continue;
      const heap = heaps.get(tag) ?? [];
      heaps.set(tag, heap);
      for (const c of piece) heap.push({ ...c, tag });
    }
    for (const heap of heaps.values())
      lots.push({ corners: heap, keep: fine ? spec.ropes : 0.75, far: fine ? 0.06 : 0.19, fine });
  }
  const floor = rest.filter((r) => r.floor).flatMap((r) => r.pieces.flat());
  const solid = rest
    .filter((r) => !r.fine || name === 'quick')
    .flatMap((r) => r.pieces.filter((piece) => boxOf(piece).y[0] < 8).flat());
  const walks = walksOn(floor, solid);
  const used = layersOf(model).filter((_, i) => i < 9);
  const hull = boxOf(floor);
  console.log(
    '  hull',
    JSON.stringify(hull, (_, v) => (typeof v === 'number' ? Number(v.toFixed(1)) : v)),
    'sails',
    JSON.stringify(info),
    'walks',
    walks.length,
  );
  await write(name, lots, used, { sails: info, walks });
}
/** Eases from 0 to 1 between two places. */
const eased = (from: number, to: number, at: number): number => {
  const t = Math.min(1, Math.max(0, (at - from) / (to - from)));
  return t * t * (3 - 2 * t);
};
{
  // A man 1.68 m tall with his arms out. His clothes are left white, and dyed when he is drawn.
  const model = await fetched('93ca2c00ee9f44dd9154e73bb9a5255b');
  const size = 1.68 / 69.8;
  const skin = await sharp(model.picture(0)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const seen = ([u, v]: readonly [number, number]): readonly [number, number, number] => {
    const x = Math.min(skin.info.width - 1, Math.floor((((u % 1) + 1) % 1) * skin.info.width));
    const y = Math.min(skin.info.height - 1, Math.floor((((v % 1) + 1) % 1) * skin.info.height));
    const at = (y * skin.info.width + x) * 3;
    return [skin.data[at] ?? 0, skin.data[at + 1] ?? 0, skin.data[at + 2] ?? 0];
  };
  /** Bones in the order of src/view/crew.ts, and how much of the first. */
  const bonesAt = (x: number, y: number): readonly [number, number, number] => {
    const far = Math.abs(x);
    const right = x < 0 ? 0 : 3;
    if (y > 50 && far > 6) {
      if (far < 12) return [4 + right, 2, eased(6, 11, far) * 255];
      if (far < 23) return [5 + right, 4 + right, eased(17.2, 21.2, far) * 255];
      return [6 + right, 5 + right, eased(26.5, 29, far) * 255];
    }
    if (y > 50) return [3, 2, eased(57, 61.5, y) * 255];
    if (y > 36) return [2, 1, eased(40, 48, y) * 255];
    const leg = x < 0 ? 10 : 13;
    if (y > 26) return [leg, 0, (1 - eased(29, 38, y)) * (0.5 + 0.5 * eased(0, 2.5, far)) * 255];
    if (y > 12) return [leg + 1, leg, (1 - eased(16.5, 22, y)) * 255];
    return [leg + 2, leg + 1, (1 - eased(2.6, 5.2, y)) * 255];
  };
  const worn = model.parts.filter((p) => !/Teeth|gland|trans/.test(p.name));
  const whole = worn.flatMap((part) =>
    cornersOf(part, (p, flat) => (flat ? [p[2], p[1], -p[0]] : [p[2] * size, p[1] * size, -p[0] * size])).map(
      (corner): Corner => {
        const [forward, up, right] = corner.place.map((n) => n / size) as [number, number, number];
        const [r, g, b] = seen(corner.uv);
        const white = Math.min(r, g, b) > 120 && Math.max(r, g, b) - Math.min(r, g, b) < 40;
        void forward;
        // 0 is skin, 1 the shirt, 2 the trousers and 3 the jerkin.
        const tag = part.material === 2 ? 3 : up > 61 || !white ? 0 : up < 20.5 ? 2 : 1;
        return { ...corner, layer: part.material === 2 ? 1 : 0, tag, bones: bonesAt(-right, up) };
      },
    ),
  );
  // A knitted cap, which the model does not have.
  const cap: Heap = [];
  const CAP = [18, 7] as const;
  const dome = (i: number, j: number): Corner => {
    const [a, b] = [(i / CAP[0]) * 2 * Math.PI, (j / CAP[1]) * 0.56 * Math.PI];
    const round = Math.sin(b) * (1 + 0.05 * Math.sin(a * 9) * Math.sin(b));
    const normal = [Math.cos(a) * Math.sin(b), Math.cos(b), Math.sin(a) * Math.sin(b)] as const;
    return {
      place: [
        0.022 + 0.113 * Math.cos(a) * round,
        1.577 + 0.115 * Math.cos(b) + 0.035 * Math.cos(a) * round,
        0.09 * Math.sin(a) * round,
      ],
      normal,
      uv: [i / 3, j / 3],
      layer: 1,
      tag: 4,
      bones: [3, 3, 255],
    };
  };
  for (let i = 0; i < CAP[0]; i++)
    for (let j = 0; j < CAP[1]; j++)
      cap.push(
        dome(i, j),
        dome(i + 1, j),
        dome(i, j + 1),
        dome(i + 1, j),
        dome(i + 1, j + 1),
        dome(i, j + 1),
      );
  const jerkin = whole.filter((c) => c.tag === 3 || c.layer === 1);
  const rest = whole.filter((c) => c.layer === 0);
  await write(
    'man',
    [
      { corners: rest, keep: 0.5, far: 0.12 },
      { corners: jerkin, keep: 0.1, far: 0.02 },
      { corners: cap, keep: 1, far: 0.5 },
    ],
    [model.picture(0) as Uint8Array, [255, 255, 255]],
    {},
  );
}
{
  const model = await fetched('8554d9c0cea14e30a5ac1dc220cabf66');
  const size = 13.5 / 75.8;
  const whole = model.parts.flatMap((p) =>
    cornersOf(p, (v, flat) => (flat ? [-v[0], v[1], -v[2]] : [-v[0] * size, v[1] * size, -v[2] * size])),
  );
  await write('whale', [{ corners: whole, keep: 0.4, far: 0.1 }], [model.picture(0) as Uint8Array], {});
}
{
  const model = await fetched('f3fa166ff6bd4ffe8133f6f6eed74d64');
  // A herring gull is about 1.4 m from wing to wing.
  const size = 1.4 / 29.6;
  const of = (wanted: (name: string) => boolean) =>
    model.parts
      .filter((p) => wanted(p.name))
      .flatMap((p) =>
        cornersOf(p, (v, flat) => (flat ? [v[2], v[1], -v[0]] : [v[2] * size, v[1] * size, -v[0] * size])),
      );
  await write(
    'gull',
    [
      { corners: of((n) => !/^feet|^eye/.test(n)), keep: 0.25, far: 0.06 },
      { corners: of((n) => /^eye/.test(n)), keep: 0.1, far: 0.05 },
    ],
    [0, 1, 2, 3, 4, 5].map((i) => model.picture(i) as Uint8Array),
    {},
    512,
  );
}
writeFileSync('src/content/models.json', `${JSON.stringify(details)}\n`);
