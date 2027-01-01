/** Waves of several sizes added together. The shader and the ship both use these, so she rides what is drawn. */
export interface Wave {
  /** Which way it runs: east and south. */
  readonly way: readonly [number, number];
  /** Metres from crest to crest, and from the middle to a crest. */
  readonly length: number;
  readonly height: number;
}
const LENGTHS = [
  { length: 97, aside: 9, share: 0.5 },
  { length: 61, aside: -21, share: 0.34 },
  { length: 41, aside: 33, share: 0.22 },
  { length: 26, aside: -38, share: 0.14 },
  { length: 17, aside: 17, share: 0.09 },
  { length: 10.5, aside: -55, share: 0.05 },
  { length: 6.7, aside: 48, share: 0.028 },
] as const;
export const WAVES = LENGTHS.length;

/** The sea raised by a wind. A swell is always left over from somewhere else. */
export const wavesFor = (from: number, strength: number, storm: boolean): readonly Wave[] => {
  const size = 0.3 + 2.3 * strength ** 1.5 * (storm ? 1.35 : 1);
  return LENGTHS.map(({ length, aside, share }) => {
    const to = ((from + 180 + aside) * Math.PI) / 180;
    return { way: [Math.sin(to), -Math.cos(to)], length, height: size * share };
  });
};

const GRAVITY = 9.81;
const TURN = 2 * Math.PI;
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

export interface Pose {
  readonly rise: number;
  /** Radians, bow up and starboard side down. */
  readonly pitch: number;
  readonly roll: number;
}
/** How she sits on the sea. She is long and heavy, so she follows only part of it. */
export const poseOn = (
  waves: readonly Wave[],
  phases: readonly number[],
  course: number,
  heel: number,
): Pose => {
  const [s, c] = [Math.sin((course * Math.PI) / 180), Math.cos((course * Math.PI) / 180)];
  const at = (ahead: number, right: number) =>
    seaAt(waves, phases, s * ahead + c * right, -c * ahead + s * right);
  const [bow, stern, port, starboard] = [at(8, 0), at(-8, 0), at(0, -4), at(0, 4)];
  return {
    rise: (bow + stern + port + starboard) / 5,
    pitch: Math.atan2(bow - stern, 16) * 0.7,
    roll: Math.atan2(port - starboard, 8) * 0.55 + heel,
  };
};
