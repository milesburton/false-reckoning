import { turn } from '../sim/sphere.ts';

/** In metres aboard: towards the bow, up from the water, and out to starboard. */
export type Spot = readonly [number, number, number];
type Shade = readonly [number, number, number];

/** What a surface is made of, so that the shader can draw its grain. */
const PLAIN = 0;
const STRAKES = 1;
const PLANKS = 2;
const CLOTH = 3;

export interface Rig {
  readonly canvas: 'easy' | 'plain' | 'press';
  /** Degrees from the bow to where the wind comes from, clockwise. */
  readonly wind: number;
  /** 0 to 1. */
  readonly strength: number;
  readonly storm: boolean;
  readonly anchored: boolean;
  readonly people: number;
  /** How worn the sails are, from 0 to 100. */
  readonly sails: number;
}
export interface Mesh {
  /** Place, direction faced, colour, then grain across, grain along, and what it is made of. */
  readonly corners: Float32Array;
  readonly triangles: Uint32Array;
}
export const STRIDE = 12;

const OAK: Shade = [0.27, 0.16, 0.085];
const DARK: Shade = [0.085, 0.055, 0.035];
const DECK: Shade = [0.46, 0.35, 0.22];
const SPAR: Shade = [0.4, 0.26, 0.13];
const ROPE: Shade = [0.13, 0.1, 0.07];
const CANVAS: Shade = [0.8, 0.74, 0.6];
const SKIN: Shade = [0.5, 0.31, 0.2];
const CLOTHES: readonly Shade[] = [
  [0.36, 0.12, 0.08],
  [0.16, 0.2, 0.3],
  [0.45, 0.38, 0.26],
  [0.2, 0.25, 0.14],
  [0.3, 0.24, 0.18],
];

const LENGTH = 11;
const KEEL = -2.2;
const STERN = -0.3;
const FORE = 0.55;
const mix = (a: number, b: number, share: number): number => a + (b - a) * share;
const clamped = (n: number, low = 0, high = 1): number => Math.max(low, Math.min(high, n));

/** Half her width at the rail: bluff at the bow, and cut off square at the stern. */
export const halfBeam = (along: number): number =>
  along > 0.1
    ? 3.5 * Math.sqrt(Math.max(0, 1 - ((along - 0.1) / 0.9) ** 2.3))
    : 3.5 * (1 - 0.3 * clamped((-along - 0.2) / 0.8) ** 2);
const railAt = (along: number): number => 2.5 + 1.1 * along * along;
const rake = (along: number, share: number): number =>
  along > 0 ? 1.9 * along ** 3 * share : -0.5 * share * along ** 2;

export const boat = (rig: Rig): Mesh => {
  const corners: number[] = [];
  const triangles: number[] = [];

  /** A sheet of little squares bent to a shape, with its directions worked out from its neighbours. */
  const sheet = (
    wide: number,
    high: number,
    shape: (u: number, v: number) => Spot,
    paint: Shade | ((u: number, v: number) => Shade),
    made = PLAIN,
    grain: (u: number, v: number) => readonly [number, number] = (u, v) => [u, v],
  ): void => {
    const first = corners.length / STRIDE;
    for (let j = 0; j <= high; j++)
      for (let i = 0; i <= wide; i++) {
        const [u, v] = [i / wide, j / high];
        const e = 0.004;
        const at = shape(u, v);
        const [a, b] = [shape(Math.min(1, u + e), v), shape(Math.max(0, u - e), v)];
        const [c, d] = [shape(u, Math.min(1, v + e)), shape(u, Math.max(0, v - e))];
        const [ux, uy, uz] = [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
        const [vx, vy, vz] = [c[0] - d[0], c[1] - d[1], c[2] - d[2]];
        const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx] as const;
        const size = Math.hypot(...n) || 1;
        corners.push(...at, n[0] / size, n[1] / size, n[2] / size);
        corners.push(...(typeof paint === 'function' ? paint(u, v) : paint), ...grain(u, v), made);
      }
    for (let j = 0; j < high; j++)
      for (let i = 0; i < wide; i++) {
        const k = first + j * (wide + 1) + i;
        triangles.push(k, k + 1, k + wide + 1, k + 1, k + wide + 2, k + wide + 1);
      }
  };
  /** A round pole between two spots. */
  const pole = (from: Spot, to: Spot, thick: number, thin: number, paint: Shade, sides = 8): void => {
    const way = [to[0] - from[0], to[1] - from[1], to[2] - from[2]] as const;
    const size = Math.hypot(...way) || 1;
    const [x, y, z] = [way[0] / size, way[1] / size, way[2] / size];
    const aside: Spot = Math.abs(y) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const p = [
      y * aside[2] - z * aside[1],
      z * aside[0] - x * aside[2],
      x * aside[1] - y * aside[0],
    ] as const;
    const length = Math.hypot(...p);
    const [px, py, pz] = [p[0] / length, p[1] / length, p[2] / length];
    const [qx, qy, qz] = [y * pz - z * py, z * px - x * pz, x * py - y * px];
    sheet(
      sides,
      1,
      (u, v) => {
        const [s, c] = [Math.sin(u * 2 * Math.PI), Math.cos(u * 2 * Math.PI)];
        const r = mix(thick, thin, v);
        return [
          from[0] + way[0] * v + (px * c + qx * s) * r,
          from[1] + way[1] * v + (py * c + qy * s) * r,
          from[2] + way[2] * v + (pz * c + qz * s) * r,
        ];
      },
      paint,
      PLAIN,
      (u, v) => [u, v * size],
    );
  };
  const rope = (from: Spot, to: Spot, r = 0.03): void => pole(from, to, r, r, ROPE, 3);
  const box = ([x, y, z]: Spot, [dx, dy, dz]: Spot, paint: Shade): void => {
    const sides: readonly ((u: number, v: number) => Spot)[] = [
      (u, v) => [x + dx * (2 * u - 1), y + dy, z + dz * (1 - 2 * v)],
      (u, v) => [x + dx * (2 * u - 1), y + dy * v, z + dz],
      (u, v) => [x + dx * (1 - 2 * u), y + dy * v, z - dz],
      (u, v) => [x + dx, y + dy * v, z + dz * (1 - 2 * u)],
      (u, v) => [x - dx, y + dy * v, z + dz * (2 * u - 1)],
    ];
    for (const side of sides) sheet(1, 1, side, paint);
  };

  // The hull, one side at a time, from keel to rail.
  const shellAt = (along: number, up: number, side: number): Spot => {
    const rail = railAt(along);
    const fine = mix(0.42, 1.5, Math.abs(along) ** 2.5);
    const round = Math.sin((clamped(up) * Math.PI) / 2) ** fine * (1 - 0.07 * clamped((up - 0.6) / 0.4) ** 2);
    return [
      along * LENGTH + rake(along, up),
      mix(KEEL + 0.8 * Math.abs(along) ** 4, rail, up),
      halfBeam(along) * round * side,
    ];
  };
  const tarred = (y: number): Shade => (y < 0.5 ? DARK : OAK);
  for (const side of [-1, 1]) {
    sheet(
      90,
      26,
      (u, v) => shellAt(u * 2 - 1, v, side),
      (u, v) => tarred(shellAt(u * 2 - 1, v, side)[1]),
      STRAKES,
      (u, v) => [v * 17, u * 22],
    );
    // Heavy strakes that stand proud of the planking.
    for (const up of [0.66, 0.8, 0.985])
      sheet(
        70,
        2,
        (u, v) => {
          const [x, y, z] = shellAt(u * 1.995 - 0.997, up + (v - 0.5) * 0.045, side);
          return [x, y, z + side * (0.1 + 0.05 * Math.sin(v * Math.PI))];
        },
        DARK,
      );
  }
  const transom = (low: number, high: number): void =>
    sheet(
      10,
      8,
      (u, v) => {
        const up = mix(low, high, v);
        const [x, y, z] = shellAt(-1, Math.min(1, up), 1);
        return [x, y + Math.max(0, up - 1) * 2.2, z * (u * 2 - 1)];
      },
      OAK,
      STRAKES,
      (_, v) => [v * 14, 0],
    );
  transom(0, 2);

  const deck = (from: number, to: number, y: number): void =>
    sheet(
      30,
      8,
      (u, v) => {
        const along = mix(from, to, u);
        return [
          along * LENGTH + rake(along, 0.9),
          y + 0.12 * (1 - (v * 2 - 1) ** 2),
          halfBeam(along) * 0.96 * (v * 2 - 1),
        ];
      },
      DECK,
      PLANKS,
      (u, v) => [v * 24, u * (to - from) * LENGTH],
    );
  const [WAIST, QUARTER, HEAD] = [1.5, 3.9, 4.1];
  deck(STERN, FORE, WAIST);
  deck(-1, STERN, QUARTER);
  deck(FORE, 0.985, HEAD);
  /** The raised works at each end, with a rail round the top. */
  const castle = (from: number, to: number, top: number): void => {
    for (const side of [-1, 1]) {
      const wall = (along: number, y: number): Spot => [
        along * LENGTH + rake(along, 1),
        y,
        halfBeam(along) * 0.95 * side,
      ];
      sheet(
        36,
        4,
        (u, v) => {
          const along = mix(from, to, u);
          return wall(along, mix(railAt(along) - 0.1, top, v));
        },
        OAK,
        STRAKES,
        (u, v) => [v * 6, u * 9],
      );
      const rail = (along: number): Spot => {
        const [x, y, z] = wall(along, top + 0.75);
        return [x, y, z];
      };
      const posts = 9;
      for (let i = 0; i <= posts; i++) {
        const along = mix(from, Math.min(to, 0.97), i / posts);
        const [x, , z] = wall(along, top);
        pole([x, top - 0.1, z], rail(along), 0.06, 0.06, OAK, 5);
        if (i > 0)
          pole(rail(mix(from, Math.min(to, 0.97), (i - 1) / posts)), rail(along), 0.08, 0.08, DARK, 5);
      }
    }
  };
  castle(-1, STERN, QUARTER + 0.25);
  castle(FORE, 0.985, HEAD + 0.25);
  const bulkhead = (along: number, top: number): void => {
    const half = halfBeam(along) * 0.95;
    sheet(
      12,
      1,
      (u, v) => [along * LENGTH, mix(WAIST, top, v), half * (u * 2 - 1)],
      (u) => (Math.abs(u - 0.5) < 0.1 ? DARK : OAK),
      STRAKES,
      (u) => [u * 18, 0],
    );
    pole([along * LENGTH, top, -half], [along * LENGTH, top, half], 0.09, 0.09, DARK, 6);
  };
  bulkhead(STERN, QUARTER + 0.1);
  bulkhead(FORE, HEAD + 0.1);
  // Steps up to the quarterdeck, a hatch, the rudder and the ship's boat.
  for (let i = 0; i < 6; i++)
    box([STERN * LENGTH + 0.3 + i * 0.28, WAIST, 2.1], [0.14, 2.2 - i * 0.38, 0.45], DECK);
  box([1.9, WAIST, 0], [0.9, 0.35, 0.9], OAK);
  box([-11.9, -1.8, 0], [0.5, 4.3, 0.09], DARK);
  for (const side of [-1, 1])
    sheet(
      16,
      6,
      (u, v) => {
        const wide = 0.85 * Math.sqrt(Math.max(0, 1 - Math.abs(u * 2 - 1) ** 2.6));
        return [
          3.1 + u * 2.6,
          WAIST + 0.25 + 0.75 * v ** 1.6 + 0.12 * (u * 2 - 1) ** 2,
          side * (wide * v ** 0.5),
        ];
      },
      SPAR,
      STRAKES,
      (_, v) => [v * 6, 0],
    );

  // Masts, and which way the yards are swung to catch the wind.
  const from = turn(rig.wind + 180) - 180;
  const swing = (clamped((180 - Math.abs(from)) * 0.5, 0, 55) * Math.PI) / 180;
  const brace = rig.anchored ? 0 : -Math.sign(from || 1) * swing;
  const [nx, nz] = [Math.cos(brace), Math.sin(brace)];
  const [yx, yz] = [-Math.sin(brace), Math.cos(brace)];
  const full = rig.anchored || Math.abs(from) < 50 ? 0.25 : 0.35 + 1.9 * Math.min(1, rig.strength * 1.25);
  const bare = rig.anchored;
  const worn = 1 - clamped(rig.sails / 100);
  const cloth = (u: number, v: number): Shade => {
    const stain = 1 - 0.5 * worn * (0.5 + 0.5 * Math.sin(u * 17 + Math.sin(v * 11) * 3));
    return [CANVAS[0] * stain, CANVAS[1] * stain, CANVAS[2] * stain * (1 - 0.1 * worn)];
  };
  const topOf = (x: number, top: number): number => x - (top - 2) * 0.015;
  const mast = (x: number, foot: number, top: number, thick: number): void =>
    pole([x, foot, 0], [topOf(x, top), top, 0], thick, thick * 0.5, SPAR, 12);
  const square = (
    x: number,
    yard: number,
    foot: number,
    above: number,
    below: number,
    set: boolean,
  ): void => {
    const cx = topOf(x, yard) + 0.35 * nx;
    const end = (u: number, y: number, ahead = 0): Spot => [
      cx + yx * u + nx * ahead,
      y,
      0.35 * nz + yz * u + nz * ahead,
    ];
    pole(end(0, yard), end(above * 1.1, yard), 0.16, 0.07, SPAR);
    pole(end(0, yard), end(-above * 1.1, yard), 0.16, 0.07, SPAR);
    if (!set) {
      for (const way of [-1, 1]) pole(end(0, yard - 0.25), end(way * above, yard - 0.2), 0.34, 0.13, CANVAS);
      return;
    }
    sheet(
      24,
      20,
      (u, v) => {
        const across = u * 2 - 1;
        const belly =
          full * Math.sin(Math.PI * Math.min(1, v * 0.86 + 0.02)) ** 0.8 * (1 - 0.75 * across * across);
        const arch = 0.9 * (1 - across * across) * v ** 4;
        return end(
          across * mix(above, below, v),
          mix(yard - 0.12, foot, v) + arch,
          belly * (above / 5.5) + 0.05,
        );
      },
      cloth,
      CLOTH,
      (u, v) => [u * above * 2.4, v * (yard - foot)],
    );
    // Ropes that hold the lower corners.
    for (const way of [-1, 1]) {
      rope(end(way * below, foot, 0.05), [x + 4, 2.6, way * 2.9]);
      rope(end(way * below, foot, 0.05), [x - 5, 2.8, way * 2.9]);
      rope(end(way * above * 1.05, yard), [topOf(x, yard + 2.6), yard + 2.6, 0]);
    }
  };
  const shrouds = (x: number, top: number, rail: number, lines: number): void => {
    for (const side of [-1, 1]) {
      const foot = (i: number): Spot => {
        const at = x - 0.4 - i * 0.62;
        return [at, rail, side * (halfBeam(at / LENGTH) * 0.97 + 0.1)];
      };
      const head: Spot = [topOf(x, top), top, 0];
      for (let i = 0; i < lines; i++) rope(foot(i), head, 0.032);
      for (let up = 1; up < 16; up++) {
        const share = up / 17;
        const on = (i: number): Spot => {
          const f = foot(i);
          return [mix(f[0], head[0], share), mix(f[1], head[1], share), mix(f[2], head[2], share)];
        };
        rope(on(0), on(lines - 1), 0.016);
      }
    }
  };
  const [MAIN, FOREMAST, MIZZEN] = [0.4, 7.4, -7];
  mast(MAIN, -1, 24, 0.36);
  mast(FOREMAST, 2, 17.5, 0.25);
  mast(MIZZEN, 2, 14.5, 0.2);
  shrouds(MAIN, 18.5, 2.7, 6);
  shrouds(FOREMAST, 14, 4.9, 4);
  shrouds(MIZZEN, 12.5, 4.9, 3);
  pole([9, 4.3, 0], [16.5, 8.2, 0], 0.22, 0.1, SPAR);
  rope([topOf(MAIN, 18.6), 18.6, 0], [8.2, 5, 0], 0.045);
  rope([topOf(FOREMAST, 14.2), 14.2, 0], [16.2, 8, 0], 0.04);
  rope([topOf(MAIN, 18), 18, 0], [topOf(MIZZEN, 12.4), 12.4, 0], 0.03);
  // The lookout's basket.
  const basket = topOf(MAIN, 19);
  sheet(
    18,
    3,
    (u, v) => {
      const r = mix(0.5, 1.05, v);
      return [basket + Math.cos(u * 2 * Math.PI) * r, 18.6 + v * 1.1, Math.sin(u * 2 * Math.PI) * r];
    },
    OAK,
    STRAKES,
    (u) => [u * 20, 0],
  );
  sheet(
    12,
    1,
    (u, v) => [basket + Math.cos(u * 2 * Math.PI) * 0.55 * v, 18.65, Math.sin(u * 2 * Math.PI) * 0.55 * v],
    DECK,
  );

  const shortened = rig.canvas === 'easy' || rig.storm;
  square(MAIN, 16.8, shortened ? 9.6 : 5.9, 5.9, 6.3, !bare && !(rig.storm && rig.canvas === 'easy'));
  if (rig.canvas === 'press') square(MAIN, 22.9, 19.9, 1.9, 2.7, !bare);
  square(FOREMAST, 13.2, shortened ? 9 : 6.8, 3.5, 3.9, !bare);
  // The slanting yard at the stern, with its three-cornered sail.
  const lee = -Math.sign(from || 1);
  const [low, peak]: readonly [Spot, Spot] = [
    [-3.1, 5.6, 0.3 * lee],
    [-10.6, 17.2, 0.3 * lee],
  ];
  pole(low, peak, 0.13, 0.07, SPAR);
  if (!bare && !rig.storm)
    sheet(
      18,
      18,
      (u, v) => {
        const head: Spot = [mix(low[0], peak[0], u), mix(low[1], peak[1], u), low[2]];
        const clew: Spot = [-10.9, 6.3, 0.9 * lee];
        const out =
          lee * full * 0.75 * Math.sin(Math.PI * v) * Math.sin(Math.PI * Math.min(1, u * 0.9 + 0.1));
        return [mix(head[0], clew[0], v), mix(head[1], clew[1], v) - 0.1, mix(head[2], clew[2], v) + out];
      },
      cloth,
      CLOTH,
      (u, v) => [u * 12, v * 8],
    );
  else pole([low[0], low[1] - 0.25, low[2]], [peak[0] + 0.5, peak[1] - 1.2, peak[2]], 0.28, 0.1, CANVAS);

  // A pennant, flying with the wind.
  const away = ((from + 180) * Math.PI) / 180;
  const flown = 0.3 + 0.7 * Math.min(1, rig.strength * 2);
  sheet(
    20,
    2,
    (u, v) => [
      topOf(MAIN, 24) + Math.cos(away) * u * 4.5 * flown,
      23.9 - 2.4 * u * (1 - flown) - (v - 0.5) * 0.55 * (1 - u * 0.8) + Math.sin(u * 9) * 0.12,
      Math.sin(away) * u * 4.5 * flown + Math.sin(u * 8) * 0.22 * u,
    ],
    [0.5, 0.06, 0.04],
  );

  const person = ([x, y, z]: Spot, i: number): void => {
    const clothes = CLOTHES[i % CLOTHES.length] as Shade;
    for (const leg of [-0.11, 0.11])
      pole([x, y, z + leg], [x, y + 0.75, z + leg * 0.8], 0.09, 0.11, CLOTHES[4] as Shade, 6);
    pole([x, y + 0.7, z], [x, y + 1.05, z], 0.2, 0.19, clothes);
    pole([x, y + 1.05, z], [x, y + 1.42, z], 0.19, 0.24, clothes);
    for (const arm of [-1, 1])
      pole([x, y + 1.38, z + arm * 0.26], [x + 0.18, y + 0.85, z + arm * 0.33], 0.075, 0.055, clothes, 6);
    sheet(
      10,
      7,
      (u, v) => [
        x + 0.13 * Math.sin(v * Math.PI) * Math.cos(u * 2 * Math.PI),
        y + 1.6 + 0.16 * Math.cos(v * Math.PI),
        z + 0.13 * Math.sin(v * Math.PI) * Math.sin(u * 2 * Math.PI),
      ],
      (_, v) => (v < 0.4 ? (CLOTHES[(i * 3 + 1) % CLOTHES.length] as Shade) : SKIN),
    );
  };
  for (const [i, post] of POSTS.slice(0, rig.people).entries()) person(post, i);
  return { corners: new Float32Array(corners), triangles: new Uint32Array(triangles) };
};

/** Where people stand. The first is at the helm, and the second in the basket. */
const POSTS: readonly Spot[] = [
  [-5.2, 4, 0.4],
  [0.1, 18.7, 0],
  [-1.6, 1.6, 1.6],
  [9, 4.2, -0.6],
  [-1.2, 1.6, -2],
  [4.9, 1.6, 2],
  [-8.6, 4, -1.5],
  [0.2, 1.6, 2.4],
  [7.3, 4.2, 1.2],
  [3.6, 1.6, -2.1],
  [-9.6, 4, 1],
  [5.5, 1.6, -0.9],
  [-2.4, 1.6, -0.4],
  [-4, 4, -1.8],
];
