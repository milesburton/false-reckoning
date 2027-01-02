/** In metres aboard: towards the bow, up from the water, and out to starboard. */
export type Spot = readonly [number, number, number];
export type Shade = readonly [number, number, number];

/** What a surface is made of, so that the shader can draw its grain. */
export const PLAIN = 0;
export const STRAKES = 1;
export const PLANKS = 2;
export const CLOTH = 3;
export const ICE = 4;
export const HIDE = 5;
export const FEATHER = 6;

export interface Mesh {
  /** Place, direction faced, colour, then grain across, grain along, and what it is made of. */
  readonly corners: Float32Array;
  readonly triangles: Uint32Array;
}
export const STRIDE = 12;
export const ROPE: Shade = [0.13, 0.1, 0.07];
export const mix = (a: number, b: number, share: number): number => a + (b - a) * share;
export const clamped = (n: number, low = 0, high = 1): number => Math.max(low, Math.min(high, n));

/** Gathers the sheets, poles and boxes a ship is made of into one mesh. `rough` is for things seen from far off. */
export const workshop = (rough = false) => {
  const corners: number[] = [];
  const triangles: number[] = [];

  /** A sheet of little squares bent to a shape, with its directions worked out from its neighbours. */
  const sheet = (
    across: number,
    down: number,
    shape: (u: number, v: number) => Spot,
    paint: Shade | ((u: number, v: number) => Shade),
    made = PLAIN,
    grain: (u: number, v: number) => readonly [number, number] = (u, v) => [u, v],
  ): void => {
    const [wide, high] = rough
      ? [Math.max(Math.min(4, across), Math.ceil(across / 4)), Math.ceil(down / 3)]
      : [across, down];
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

  return {
    sheet,
    pole,
    rope,
    box,
    finished: (): Mesh => ({ corners: new Float32Array(corners), triangles: new Uint32Array(triangles) }),
  };
};
export type Workshop = ReturnType<typeof workshop>;
