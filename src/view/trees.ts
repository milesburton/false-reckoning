import { type Outlook, RINGS, SPOKES } from '../sim/outlook.ts';

/** Each tree: where it stands, counted in spokes and rings, its height in metres, and which picture. */
export const TREE = 4;
export const MOST_TREES = 36_000;
/** Pictures of each kind, side by side, with one kind to a row. */
export const SHAPES = 4;
export const KINDS = ['palm', 'broad', 'fir'] as const;
type Kind = (typeof KINDS)[number];
/** Rings past the first land that get trees one by one. Beyond, woods are only a texture. */
const DEEP = 62;
const TALL: Readonly<Record<Kind, readonly [number, number]>> = {
  palm: [10, 7],
  broad: [5, 10],
  fir: [6, 12],
};

const chance = (n: number, salt: number): number => {
  const x = Math.sin(n * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
};
/** How wooded a colour seen from a satellite is, from 0 to 1. The land shader does the same sum. */
export const wooded = (r: number, g: number, b: number): number => {
  const green = Math.max(0, Math.min(1, ((g - r) / Math.max(1, g) + 0.02) / 0.2));
  const dark = Math.max(0, Math.min(1, (125 - (r + g + b) / 3) / 50));
  return green * dark;
};

const kindAt = (growth: Outlook['growth'], metres: number, pick: number): Kind => {
  if (growth === 'firs') return pick < 0.8 ? 'fir' : 'broad';
  if (growth === 'palms') return pick < (metres < 7 ? 0.45 : 0.05) ? 'palm' : 'broad';
  return pick < 0.15 ? 'fir' : 'broad';
};

/** Trees for the nearest shore and the hills just behind it. */
export const treesOn = ({ metres, colours, growth }: Outlook): Float32Array => {
  const first = metres.findIndex((m) => m > 0);
  if (first < 0) return new Float32Array(0);
  const list: number[] = [];
  const from = Math.floor(first / SPOKES);
  for (let ring = from; ring < Math.min(RINGS - 1, from + DEEP); ring++)
    for (let spoke = 0; spoke < SPOKES; spoke++) {
      const i = ring * SPOKES + spoke;
      const high = metres[i] as number;
      // Nothing grows on the beach itself.
      if (high < 1.6) continue;
      const [r, g, b] = [0, 1, 2].map((c) => colours[i * 4 + c] as number) as [number, number, number];
      const woods = wooded(r, g, b);
      // On dry ground bushes keep together, as along a stream.
      const clump = chance(Math.floor(spoke / 17) + 97 * Math.floor(ring / 5), 7) ** 3;
      if (chance(i, 1) > Math.max(woods, 0.3 * clump)) continue;
      const kind = kindAt(growth, high, chance(i, 2));
      const [least, more] = TALL[kind];
      list.push(
        spoke + chance(i, 3) * 0.98,
        ring + chance(i, 4) * 0.98,
        // Most are small, and a few stand well above the rest.
        (least + more * chance(i, 5) ** 1.6) * (0.45 + 0.55 * Math.min(1, woods * 2)),
        KINDS.indexOf(kind) * SHAPES + Math.floor(chance(i, 6) * SHAPES),
      );
      if (list.length >= MOST_TREES * TREE) return new Float32Array(list);
    }
  return new Float32Array(list);
};

/** Pixels across one picture of a tree. */
const CELL = 128;
/** Pictures of trees: red is how much light reaches a leaf, and blue is bark. */
export const drawTrees = (): HTMLCanvasElement => {
  const sheet = document.createElement('canvas');
  Object.assign(sheet, { width: CELL * SHAPES, height: CELL * KINDS.length });
  const pen = sheet.getContext('2d') as CanvasRenderingContext2D;
  const leaf = (light: number) => `rgb(${Math.round(Math.max(0, Math.min(1, light)) * 255)} 0 0)`;
  const trunk = (x: number, top: number, wide: number, lean: number) => {
    pen.strokeStyle = 'rgb(150 0 255)';
    pen.lineWidth = wide;
    pen.beginPath();
    pen.moveTo(x, CELL);
    pen.quadraticCurveTo(x, (CELL + top) / 2, x + lean, top);
    pen.stroke();
  };
  const draws: Readonly<Record<Kind, (seed: number) => void>> = {
    palm: (seed) => {
      const lean = (chance(seed, 1) - 0.5) * 34;
      const [x, y] = [64 + lean, 34];
      trunk(64, y, 4, lean);
      pen.lineCap = 'round';
      for (let i = 0; i < 17; i++) {
        const angle = (i / 17) * 2 * Math.PI + chance(seed + i, 2) * 0.3;
        const [out, up] = [Math.cos(angle), Math.sin(angle)];
        const long = 30 + 14 * chance(seed + i, 3);
        pen.strokeStyle = leaf(0.55 - up * 0.4);
        for (let j = 1; j <= 9; j++) {
          const t = j / 9;
          const [px, py] = [x + out * long * t, y + up * long * 0.45 * t + 26 * t * t - 8 * t];
          pen.lineWidth = 2;
          pen.beginPath();
          pen.moveTo(px - out * 4, py - 2);
          pen.lineTo(px + out * 2, py + 9 * (1 - t * 0.6));
          pen.stroke();
        }
      }
    },
    broad: (seed) => {
      trunk(64, 60, 6, 0);
      // Lower and darker clumps of leaves first.
      const clumps = Array.from({ length: 26 }, (_, i) => {
        const angle = chance(seed + i, 4) * 2 * Math.PI;
        const out = Math.sqrt(chance(seed + i, 5));
        return { x: 64 + Math.cos(angle) * out * 42, y: 55 + Math.sin(angle) * out * 36 };
      }).sort((a, b) => b.y - a.y);
      for (const [i, { x, y }] of clumps.entries())
        for (let j = 0; j < 60; j++) {
          const angle = chance(seed + i * 61 + j, 6) * 2 * Math.PI;
          const out = Math.sqrt(chance(seed + i * 61 + j, 7)) * 15;
          const [px, py] = [x + Math.cos(angle) * out, y + Math.sin(angle) * out * 0.8];
          pen.fillStyle = leaf(0.92 - (py - 12) / 130 - (py - y) / 42 + 0.16 * chance(j, i));
          pen.fillRect(px - 2, py - 2, 4, 4);
        }
    },
    fir: (seed) => {
      trunk(64, 16, 4, 0);
      for (let y = 118; y > 6; y -= 4) {
        const wide = ((y - 4) / 114) * (24 + 7 * chance(seed + y, 8));
        for (let j = 0; j < 16; j++) {
          const side = (chance(seed + y * 17 + j, 9) * 2 - 1) * wide;
          pen.strokeStyle = leaf(0.72 - 0.35 * (y / CELL) + 0.28 * chance(seed + y * 17 + j, 10));
          pen.lineWidth = 3;
          pen.beginPath();
          pen.moveTo(64 + side * 0.5, y - 5);
          pen.lineTo(64 + side, y + 3);
          pen.stroke();
        }
      }
    },
  };
  for (const [row, kind] of KINDS.entries())
    for (let col = 0; col < SHAPES; col++) {
      pen.save();
      pen.beginPath();
      pen.rect(col * CELL + 2, row * CELL + 2, CELL - 4, CELL - 2);
      pen.clip();
      pen.translate(col * CELL, row * CELL);
      draws[kind](row * 100 + col * 1000 + 1);
      pen.restore();
    }
  return sheet;
};
