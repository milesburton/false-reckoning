import { noise } from '../sim/random.ts';
import { clamped, FEATHER, HIDE, ICE, type Mesh, mix, type Shade, type Spot, workshop } from './shape.ts';

const ROUND = 2 * Math.PI;
/** Noise that joins up with itself after a full turn. */
const around = (seed: number, angle: number, fine: number, row: number): number =>
  noise(seed, 40 + Math.cos(angle) * fine, 40 + Math.sin(angle) * fine + row * 17) * 2 - 1;

export interface Berg {
  readonly mesh: Mesh;
  /** Metres across the water, from the middle, and up. */
  readonly round: number;
  readonly high: number;
}
/** Ice broken from a glacier: flat-topped, blocky or worn to peaks. */
export const berg = (seed: number, size: number): Berg => {
  const roll = (n: number) => noise(seed + 3, n * 9.7, 0.5);
  const sort = seed % 3;
  const high = mix(14, 62, size);
  const round = high * ([1.9, 1.15, 1.35][sort] as number) * (0.85 + 0.4 * roll(1));
  const long = 1 + 0.55 * roll(2);
  const tilt = (roll(3) - 0.5) * 0.3;
  /** Distance from the middle to the edge, with flat faces where pieces have broken away. */
  const edge = (a: number): number => {
    const faces = 5 + (seed % 4);
    const corner = ((a / ROUND) * faces + 0.4 * around(seed, a, 1, 3)) % 1;
    const flat = 0.9 + 0.2 * Math.abs(corner - 0.5);
    return (
      round *
      (flat + 0.2 * around(seed, a, 1.3, 0) + 0.09 * around(seed, a, 4, 1) + 0.03 * around(seed, a, 14, 2))
    );
  };
  const topAt = (x: number, z: number): number => {
    const [u, v] = [x / round, z / round];
    const ridge = (fine: number, row: number) =>
      1 - Math.abs(noise(seed + row, 50 + u * fine, 50 + v * fine) * 2 - 1);
    const rough = (noise(seed + 9, 50 + u * 9, 50 + v * 9) - 0.5) * 0.05 + (ridge(5, 11) - 0.5) * 0.06;
    const lean = u * tilt;
    if (sort === 0) return high * (0.9 + lean + rough);
    if (sort === 1) return high * (0.72 + lean * 2 + 0.28 * ridge(1.4, 7) + rough * 2);
    const peak = (px: number, pz: number, wide: number, tall: number) =>
      tall * Math.max(0, 1 - Math.hypot(u - px, v - pz) / wide) ** 1.25;
    const crown = Math.max(
      peak(-0.25 + 0.3 * roll(5), 0.1, 0.95, 1),
      peak(0.5, -0.2 + 0.4 * roll(6), 0.6, 0.65),
      0.14,
    );
    return high * (crown * (0.72 + 0.4 * ridge(3, 8)) + rough * 2);
  };
  const shop = workshop();
  const WALL = 0.6;
  const shape = (turn: number, v: number): Spot => {
    const a = turn * ROUND;
    const far = edge(a);
    const [c, s] = [Math.cos(a) * long, Math.sin(a)];
    if (v <= WALL) {
      const up = v / WALL;
      const rim = Math.max(1.2, topAt(c * far * 0.93, s * far * 0.93));
      const y = mix(-5, rim, up ** 1.1);
      // The sea cuts a notch at the waterline, and melting leaves a foot that runs out below it.
      const notch = 0.05 * Math.exp(-(((y - 1.1) / 0.9) ** 2)) * (1 + around(seed, a, 6, 5));
      const foot = 0.14 * clamped(-y / 5);
      const crag = 0.035 * around(seed, a + y * 0.02, 9, 20 + Math.floor(y / 4)) * clamped(up * 3);
      const r = far * (1 - 0.07 * up + foot - notch + crag);
      return [c * r, y, s * r];
    }
    const r = far * 0.93 * (1 - (v - WALL) / (1 - WALL));
    return [c * r, Math.max(1.2, topAt(c * r, s * r)), s * r];
  };
  shop.sheet(128, 64, shape, [0.8, 0.86, 0.9], ICE, (u, v) => [u * ROUND * round, shape(u, v)[1]]);
  return { mesh: shop.finished(), round: round * 1.1, high };
};

/** A body round in section, from nose to tail, with its height and half width at each place. */
const body = (
  shop: ReturnType<typeof workshop>,
  long: number,
  at: (u: number) => { readonly up: number; readonly tall: number; readonly wide: number },
  back: Shade,
  belly: Shade,
): void =>
  shop.sheet(
    28,
    16,
    (v, u) => {
      const { up, tall, wide } = at(u);
      const a = v * ROUND;
      return [long * (0.5 - u), up + Math.cos(a) * tall, Math.sin(a) * wide];
    },
    (v) => (Math.cos(v * ROUND) > -0.25 ? back : belly),
    HIDE,
    (v, u) => [v * 4, u * long],
  );
/** A flat fin that runs out from a root to a tip and back. */
const fin = (
  shop: ReturnType<typeof workshop>,
  root: Spot,
  tip: Spot,
  chord: Spot,
  paint: Shade,
  thin = 0.08,
): void => {
  const thick = Math.hypot(...chord) * thin;
  const standing = Math.abs(tip[1] - root[1]) > Math.abs(tip[2] - root[2]);
  for (const side of [-1, 1])
    shop.sheet(
      6,
      6,
      (u, v) => {
        const taper = (1 - v) ** 0.7;
        const bulge = side * thick * Math.sin(u * Math.PI) * taper;
        const on = (i: 0 | 1 | 2) => mix(root[i], tip[i], v) + chord[i] * (u - 0.5) * taper;
        return [on(0), on(1) + (standing ? 0 : bulge), on(2) + (standing ? bulge : 0)];
      },
      paint,
      HIDE,
      (u, v) => [u, v],
    );
};

const SLATE: Shade = [0.045, 0.05, 0.055];
const PALE: Shade = [0.34, 0.35, 0.34];
/** A large whale, 17 m long, with its nose to the front and its middle at no height. */
export const whale = (): Mesh => {
  const shop = workshop();
  body(
    shop,
    17,
    (u) => {
      const swell = u < 0.3 ? Math.sin((u / 0.3) * (Math.PI / 2)) ** 0.6 : ((1 - u) / 0.7) ** 1.15;
      return { up: 0.5 * u * u, tall: Math.max(0.1, 1.5 * swell), wide: Math.max(0.16, 1.65 * swell) };
    },
    SLATE,
    PALE,
  );
  fin(shop, [-3.3, 1.02, 0], [-4.1, 1.75, 0], [1.3, 0.1, 0], SLATE, 0.05);
  for (const side of [-1, 1]) {
    fin(shop, [-8.1, 0.5, 0], [-9.3, 0.55, side * 2.3], [1.5, 0, 0], SLATE, 0.06);
    fin(shop, [3.4, -0.5, side * 1.3], [1.9, -1.1, side * 3.2], [1.2, 0, 0], SLATE);
  }
  return shop.finished();
};
const GREY: Shade = [0.09, 0.105, 0.125];
/** A common dolphin, 2.3 m long. */
export const dolphin = (): Mesh => {
  const shop = workshop();
  body(
    shop,
    2.3,
    (u) => {
      const beak = clamped(u / 0.1);
      const swell =
        u < 0.1
          ? 0.2
          : u < 0.4
            ? mix(0.55, 1, Math.sin(((u - 0.1) / 0.3) * (Math.PI / 2)))
            : ((1 - u) / 0.6) ** 0.9;
      const thick = 0.23 * (u < 0.1 ? 0.18 + 0.1 * beak : swell);
      return { up: -0.05 * (1 - beak), tall: Math.max(0.02, thick), wide: Math.max(0.015, thick * 0.9) };
    },
    GREY,
    [0.5, 0.48, 0.42],
  );
  fin(shop, [-0.05, 0.2, 0], [-0.27, 0.45, 0], [0.32, 0, 0], GREY);
  for (const side of [-1, 1]) {
    fin(shop, [-1.1, 0, 0], [-1.26, 0, side * 0.27], [0.22, 0, 0], GREY);
    fin(shop, [0.45, -0.12, side * 0.16], [0.24, -0.27, side * 0.4], [0.2, 0, 0], GREY);
  }
  return shop.finished();
};

/** A seabird with its wings spread: white with dark tips, or dark all over. The shader flaps them. */
export const bird = (dark: boolean): Mesh => {
  const shop = workshop();
  const paint: Shade = dark ? [0.05, 0.045, 0.04] : [0.78, 0.78, 0.76];
  const tip: Shade = dark ? [0.04, 0.035, 0.03] : [0.06, 0.06, 0.065];
  const grow = dark ? 0.6 : 1.15;
  shop.sheet(
    10,
    10,
    (v, u) => {
      const thick = 0.085 * grow * Math.sin(Math.PI * clamped(u * 0.94 + 0.03)) ** 0.7;
      return [
        grow * (0.34 - 0.72 * u),
        Math.cos(v * ROUND) * thick,
        Math.sin(v * ROUND) * thick * (u > 0.8 ? 1.5 : 1),
      ];
    },
    (_, u) => (u < 0.07 ? [0.55, 0.4, 0.15] : paint),
    FEATHER,
    () => [0, 0],
  );
  for (const side of [-1, 1])
    shop.sheet(
      10,
      3,
      (u, v) => {
        const sweep = u < 0.45 ? 0.12 * u : 0.054 - 0.42 * (u - 0.45);
        const chord = mix(0.2, 0.05, u ** 1.6);
        return [
          grow * (0.08 + sweep - chord * (v - 0.3)),
          grow * 0.1 * Math.sin(u * 2.4) * 0.6,
          side * grow * (0.05 + u * 0.72),
        ];
      },
      (u) => (u > 0.82 ? tip : paint),
      FEATHER,
      (u) => [u, 0],
    );
  return shop.finished();
};
