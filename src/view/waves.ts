/** Waves of several sizes added together. The shader and the ship both use these, so she rides what is drawn. */
export interface Wave {
  /** Which way it runs: east and south. */
  readonly way: readonly [number, number];
  /** Metres from crest to crest, and from the middle to a crest. */
  readonly length: number;
  readonly height: number;
}
export interface Swell {
  readonly from: number;
  /** Metres from trough to crest. */
  readonly height: number;
  /** Seconds between its crests. */
  readonly seconds?: number;
}
export const GRAVITY = 9.81;
const TURN = 2 * Math.PI;

/** Metres of open water the wind has had to work on. A whole weather system is about this wide. */
const FETCH = 500_000;
/** Height of the highest third of the waves, and seconds between the largest: see docs/.../reference/sea.md. */
export const seaFor = (metres: number): { readonly height: number; readonly period: number } => {
  const u = Math.max(0.5, metres);
  const reach = (GRAVITY * FETCH) / u ** 2;
  return {
    height: (u ** 2 / GRAVITY) * Math.min(0.243, 0.0016 * Math.sqrt(reach)),
    period: (u / GRAVITY) * Math.min(8.134, 0.286 * Math.cbrt(reach)),
  };
};
/** The wind that the sea is drawn for. A day's average is calmer than its best hours, and a true light sea looks flat: see the docs. */
export const livelier = (metres: number): number => 4.5 + 1.15 * metres;
/** How many times shorter than full grown the drawn waves are. A young sea is steep, and looks far rougher. */
export const STEEP = 2.3;
/** The share of the sea that is white with breaking waves. */
export const whiteFor = (metres: number): number => Math.min(0.4, 2.95e-6 * metres ** 3.52);

/** The wind's own waves, sorted by how quick they are next to the largest. Each stands for all those between two edges. */
const QUICK = [
  { to: 0.86, mid: 0.8, aside: 6 },
  { to: 0.97, mid: 0.92, aside: -9 },
  { to: 1.08, mid: 1.02, aside: 14 },
  { to: 1.22, mid: 1.15, aside: -21 },
  { to: 1.42, mid: 1.31, aside: 24 },
  { to: 1.72, mid: 1.56, aside: -33 },
  { to: 2.2, mid: 1.93, aside: 38 },
  { to: 3, mid: 2.55, aside: -47 },
  { to: 4.2, mid: 3.5, aside: 41 },
  { to: Number.POSITIVE_INFINITY, mid: 5, aside: -12 },
] as const;
/** A swell has nearly one length, and two of those beat together in sets. */
const ROLLERS = [
  { quick: 1, aside: 0, share: 0.8 },
  { quick: 1.14, aside: 11, share: 0.6 },
] as const;
export const WAVES = QUICK.length + ROLLERS.length;

const lengthOf = (seconds: number): number => (GRAVITY * seconds ** 2) / TURN;
/** The share of a full sea's energy in waves slower than this, by Pierson and Moskowitz. */
const slower = (quick: number): number => (quick === 0 ? 0 : Math.exp(-1.25 / quick ** 4));
const wayFrom = (from: number, aside: number): readonly [number, number] => {
  const to = ((from + 180 + aside) * Math.PI) / 180;
  return [Math.sin(to), -Math.cos(to)];
};

/** The sea raised by a wind of so many metres a second, over a swell from somewhere else. */
export const wavesFor = (from: number, metres: number, swell: Swell, steep = 1): readonly Wave[] => {
  const { height, period } = seaFor(metres);
  return [
    ...QUICK.map(({ to, mid, aside }, i) => ({
      way: wayFrom(from, aside),
      length: lengthOf(period / mid) / steep,
      height: (height / 4) * Math.sqrt(2 * (slower(to) - slower(QUICK[i - 1]?.to ?? 0))),
    })),
    ...ROLLERS.map(({ quick, aside, share }) => ({
      way: wayFrom(swell.from, aside),
      length: lengthOf((swell.seconds ?? 11.5) / quick),
      height: (swell.height / 2) * share * Math.SQRT1_2,
    })),
  ];
};

/** Moves each wave on by some seconds, seen from a ship moving at so many metres a second east and south. */
export const rolled = (
  phases: readonly number[],
  waves: readonly Wave[],
  seconds: number,
  [east, south]: readonly [number, number],
): readonly number[] =>
  waves.map(({ way, length }, i) => {
    const k = TURN / length;
    const moved =
      (phases[i] ?? i * 1.7) +
      k * (way[0] * east + way[1] * south) * seconds -
      Math.sqrt(GRAVITY * k) * seconds;
    return ((moved % TURN) + TURN) % TURN;
  });

/** Height of the sea some metres east and south of the ship. */
export const seaAt = (
  waves: readonly Wave[],
  phases: readonly number[],
  east: number,
  south: number,
): number =>
  waves.reduce(
    (sum, { way, length, height }, i) =>
      sum + height * Math.sin((TURN / length) * (way[0] * east + way[1] * south) + (phases[i] as number)),
    0,
  );

/** How far the sea usually is from its middle height: a quarter of the height of the large waves. */
export const unevenness = (waves: readonly Wave[]): number =>
  Math.sqrt(waves.reduce((sum, { height }) => sum + height ** 2 / 2, 0));
/** How many times its usual unevenness a sea must rise for a share of it to be higher (Abramowitz and Stegun 26.2.22). */
export const rarely = (share: number): number => {
  const t = Math.sqrt(-2 * Math.log(Math.max(1e-9, Math.min(0.5, share))));
  return t - (2.30753 + 0.27061 * t) / (1 + 0.99229 * t + 0.04481 * t * t);
};
