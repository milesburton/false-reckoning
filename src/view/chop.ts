import { GRAVITY } from './waves.ts';

/** Waves too small to be worth a shape, drawn into two squares of slopes that repeat without a join. */
export const CHOPS = 44;
/** Metres across each square, and the lengths of wave it holds. */
export const TILES = [
  { size: 29, longest: 11, shortest: 1.3, share: 0.42 },
  { size: 3.7, longest: 1.5, shortest: 0.09, share: 0.5 },
] as const;
/** Pixels across each square. */
export const CHOP_SIDE = 256;

const chance = (n: number): number => {
  const x = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return x - Math.floor(x);
};
/** How much slopes differ from level: it grows with the wind, as Cox and Munk found from the glitter of the sun. */
export const ruffled = (metres: number): number => 0.003 + 0.00512 * Math.min(18, metres);

interface Chop {
  /** Whole waves across the square, east and south. */
  readonly across: readonly [number, number];
  readonly speed: number;
  /** Share of the square's slope. */
  readonly part: number;
}
/** Always the same waves, each turned to run with the wind when it is drawn. */
export const chopFor = (tile: 0 | 1, from: number): readonly Chop[] => {
  const { size, longest, shortest } = TILES[tile];
  const wind = ((from + 180) * Math.PI) / 180;
  return Array.from({ length: CHOPS }, (_, i) => {
    const length = longest * (shortest / longest) ** ((i + chance(i + tile * 91)) / CHOPS);
    // Most run with the wind, and a few across it.
    const r = chance(i * 3.7 + 5 + tile * 17) * 2 - 1;
    const way = wind + Math.sign(r) * Math.abs(r) ** 1.5 * 1.7;
    const many = size / length;
    const [e, s] = [Math.round(Math.sin(way) * many), Math.round(-Math.cos(way) * many)];
    const across: readonly [number, number] = e === 0 && s === 0 ? [1, 0] : [e, s];
    const k = (2 * Math.PI * Math.hypot(...across)) / size;
    // The smallest are pulled flat by the skin of the water, not by their weight.
    return {
      across,
      speed: Math.sqrt(GRAVITY * k + 7.4e-5 * k ** 3),
      part: 0.6 + 0.8 * chance(i * 9.1 + tile),
    };
  });
};
/** East, south, phase and steepness of each wave, ready for the shader. */
export const chopAt = (tile: 0 | 1, from: number, metres: number, seconds: number): Float32Array => {
  const waves = chopFor(tile, from);
  const sum = waves.reduce((all, { part }) => all + part ** 2 / 2, 0);
  const steep = Math.sqrt((ruffled(metres) * TILES[tile].share) / sum);
  return new Float32Array(
    waves.flatMap(({ across, speed, part }, i) => [
      ...across,
      (chance(i * 5.3) * 2 * Math.PI - speed * seconds) % (2 * Math.PI),
      steep * part,
    ]),
  );
};

/** A square of lace, as foam is when it breaks up. It repeats without a join. */
export const laceOf = (side: number): Uint8Array => {
  const pixels = new Uint8Array(side * side);
  const layers = [
    [5, 0.36],
    [11, 0.3],
    [23, 0.2],
    [47, 0.14],
  ].map(([cells = 1, share = 0], n) => ({
    cells,
    share,
    spots: Array.from({ length: cells * cells }, (_, i) => [
      chance(i * 1.3 + n * 999),
      chance(i * 2.9 + n * 777),
    ]),
  }));
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++) {
      let sum = 0;
      for (const { cells, share, spots } of layers) {
        const [u, v] = [(x / side) * cells, (y / side) * cells];
        let [near, next] = [9, 9];
        for (let j = -1; j <= 1; j++)
          for (let i = -1; i <= 1; i++) {
            const [a, b] = [Math.floor(u) + i, Math.floor(v) + j];
            const [dx, dy] = spots[((b + cells) % cells) * cells + ((a + cells) % cells)] as [number, number];
            const d = Math.hypot(a + dx - u, b + dy - v);
            if (d < near) [near, next] = [d, near];
            else if (d < next) next = d;
          }
        // White where two bubbles meet.
        sum += Math.max(0, 1 - (next - near) * 2.6) * share;
      }
      pixels[y * side + x] = Math.round(Math.min(1, sum * 1.25) * 255);
    }
  return pixels;
};
