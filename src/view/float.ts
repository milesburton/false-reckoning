import type { Build } from './builds.ts';
import { GRAVITY, type Wave } from './waves.ts';

/** How a hull sits in the water and answers to waves and wind, worked out from her size and shape. See docs/.../reference/sea.md. */
export interface Hull {
  /** Metres along the water, across, and down. */
  readonly long: number;
  readonly wide: number;
  readonly deep: number;
  /** Kilograms of water pushed aside, which is also what she weighs. */
  readonly weight: number;
  /** How stiff she is: metres from her middle of weight up to the point she swings from. */
  readonly stiff: number;
  /** Seconds to roll, pitch and bob once if left alone. */
  readonly roll: number;
  readonly pitch: number;
  readonly bob: number;
  /** Square metres of sail, and how high its middle is above the middle of her underwater side. */
  readonly canvas: number;
  readonly arm: number;
}
/** Share of a box of the same size that is hull, and of its top that is water line. Usual for round wooden ships. */
const [FULL, PLAN] = [0.48, 0.78];
const WATER = 1025;
const AIR = 1.2;

/** Square metres, and the height of the middle. */
const sailOf = ({ masts }: Build): readonly [number, number] => {
  const parts = masts.map(({ sail }): readonly [number, number] =>
    sail.kind === 'square'
      ? [(sail.above + sail.below) * (sail.yard - sail.foot), (sail.yard + sail.foot) / 2]
      : [
          Math.abs(
            (sail.peak[0] - sail.low[0]) * (sail.clew[1] - sail.low[1]) -
              (sail.clew[0] - sail.low[0]) * (sail.peak[1] - sail.low[1]),
          ) / 2,
          (sail.low[1] + sail.peak[1] + sail.clew[1]) / 3,
        ],
  );
  const area = parts.reduce((sum, [a]) => sum + a, 0);
  return [area, parts.reduce((sum, [a, high]) => sum + a * high, 0) / area];
};

/** `cargo` is how full the hold is, from 0 to 1. Stores lie low, so eating them makes her less steady. */
export const hullOf = (build: Build, cargo: number): Hull => {
  const [long, wide, deep] = [build.half * 1.84, build.beam * 2, -build.keel];
  const swing = (PLAN ** 2 * wide ** 2) / (12 * FULL * deep);
  const stiff = Math.max(0.25, swing + 0.62 * deep - (0.91 - 0.06 * cargo) * deep);
  const [canvas, high] = sailOf(build);
  return {
    long,
    wide,
    deep,
    weight: WATER * FULL * long * wide * deep,
    stiff,
    // Water dragged along with the hull makes her seem wider and heavier than she is.
    roll: (2 * Math.PI * 0.42 * wide) / Math.sqrt(GRAVITY * stiff),
    pitch: 2 * Math.PI * Math.sqrt((2 * FULL * deep) / (GRAVITY * PLAN)) * 0.95,
    bob: 2 * Math.PI * Math.sqrt((1.9 * FULL * deep) / (GRAVITY * PLAN)),
    canvas,
    arm: high + deep / 2,
  };
};

/** Radians she leans, starboard down, with a wind of so many metres a second from so many degrees off the bow. */
export const heelOf = (hull: Hull, metres: number, from: number, set: number): number => {
  const push = 0.5 * AIR * 1.2 * metres ** 2 * hull.canvas * set;
  const lean = (push * hull.arm) / (hull.weight * GRAVITY * hull.stiff);
  return -Math.sin((from * Math.PI) / 180) * Math.min(0.4, lean);
};

export interface Pose {
  readonly rise: number;
  /** Radians, bow up and starboard side down. */
  readonly pitch: number;
  readonly roll: number;
}
export interface Ride extends Pose {
  /** How fast each is changing. */
  readonly speeds: Pose;
}
/** The average of a wave over a length, and of its slope: waves shorter than she is push both ways at once. */
const spread = (u: number): number => (Math.abs(u) < 1e-3 ? 1 : Math.sin(u) / u);
const tilted = (u: number): number =>
  Math.abs(u) < 0.05 ? 1 : (3 * (Math.sin(u) - u * Math.cos(u))) / u ** 3;

/** Where the sea would have her at this moment if she had no weight. */
export const pushOn = (
  hull: Hull,
  waves: readonly Wave[],
  phases: readonly number[],
  course: number,
  heel: number,
): Pose => {
  const [s, c] = [Math.sin((course * Math.PI) / 180), Math.cos((course * Math.PI) / 180)];
  return waves.reduce<Pose>(
    (sum, { way, length, height }, i) => {
      const k = (2 * Math.PI) / length;
      const [ahead, right] = [k * (s * way[0] - c * way[1]), k * (c * way[0] + s * way[1])];
      const [u, v] = [(ahead * hull.long) / 2, (right * hull.wide) / 2];
      // The sea is calmer lower down, where most of the hull is.
      const felt = height * Math.exp((-k * hull.deep) / 2);
      const phase = phases[i] as number;
      return {
        rise: sum.rise + felt * spread(u) * spread(v) * Math.sin(phase),
        pitch: sum.pitch + felt * ahead * tilted(u) * spread(v) * Math.cos(phase),
        roll: sum.roll - felt * right * spread(u) * tilted(v) * Math.cos(phase),
      };
    },
    { rise: 0, pitch: 0, roll: heel },
  );
};

/** How quickly each motion dies away, as a share of stopping dead. A round hull hardly slows its own roll. */
const DAMP: Pose = { rise: 0.35, pitch: 0.3, roll: 0.12 };
const STEP = 1 / 40;
const PARTS = ['rise', 'pitch', 'roll'] as const;

/** At rest exactly where the sea puts her. */
export const settledOn = (pose: Pose): Ride => ({ ...pose, speeds: { rise: 0, pitch: 0, roll: 0 } });
/** Moves her on by some seconds, as weights on springs. */
export const ridden = (hull: Hull, before: Ride, push: Pose, seconds: number): Ride => {
  const steps = Math.max(1, Math.ceil(seconds / STEP));
  const dt = seconds / steps;
  const period: Pose = { rise: hull.bob, pitch: hull.pitch, roll: hull.roll };
  const after = PARTS.map((part) => {
    const w = (2 * Math.PI) / period[part];
    let [at, speed] = [before[part], before.speeds[part]];
    for (let i = 0; i < steps; i++) {
      // The further she rolls, the more water her sides and keel drag with them.
      const drag = DAMP[part] + (part === 'roll' ? 1.5 * Math.abs(at) : 0);
      speed += (w * w * (push[part] - at) - 2 * drag * w * speed) * dt;
      at += speed * dt;
    }
    return [at, speed] as const;
  });
  const pose = (i: 0 | 1): Pose => ({
    rise: after[0]?.[i] ?? 0,
    pitch: after[1]?.[i] ?? 0,
    roll: after[2]?.[i] ?? 0,
  });
  return { ...pose(0), speeds: pose(1) };
};
