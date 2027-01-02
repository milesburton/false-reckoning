/** Somebody watching the ship from a little way off. */
export interface Eye {
  /** The compass direction looked in. */
  readonly facing: number;
  /** Degrees looked down. */
  readonly down: number;
  /** Metres from the ship. */
  readonly away: number;
}
/** The middle of the view: about the height of her lower sails, or of her deck from close by. */
const aimAt = (away: number): number => 3.6 + 4.4 * Math.min(1, Math.max(0, (away - 14) / 20));
const LOWEST = 3;
const RAD = Math.PI / 180;
/** Degrees from the top of the picture to the bottom, and the least from side to side. */
const TALL = 42;
const NARROW = 40;

export const settled = ({ facing, down, away }: Eye): Eye => {
  const far = Math.max(13, Math.min(260, away));
  // Never under the water, and never straight down.
  const least = (Math.asin(Math.max(-1, (LOWEST - aimAt(far)) / far)) / RAD) * 0.95;
  return { facing: ((facing % 360) + 360) % 360, down: Math.max(least, Math.min(55, down)), away: far };
};

export interface Sight {
  /** East, up and south of the ship, in metres. */
  readonly at: readonly [number, number, number];
  readonly ahead: readonly [number, number, number];
  readonly right: readonly [number, number, number];
  readonly up: readonly [number, number, number];
  /** Half the picture's width and height, one metre away. */
  readonly wide: number;
  readonly high: number;
}
export const sightOf = (eye: Eye, width: number, height: number): Sight => {
  const { facing, down, away } = settled(eye);
  const [sf, cf, sd, cd] = [
    Math.sin(facing * RAD),
    Math.cos(facing * RAD),
    Math.sin(down * RAD),
    Math.cos(down * RAD),
  ];
  const ahead = [sf * cd, -sd, -cf * cd] as const;
  const shape = width / height;
  const high = Math.max(Math.tan((TALL / 2) * RAD), Math.tan((NARROW / 2) * RAD) / shape);
  return {
    at: [-ahead[0] * away, aimAt(away) - ahead[1] * away, -ahead[2] * away],
    ahead,
    right: [cf, 0, sf],
    up: [sf * sd, cd, -cf * sd],
    wide: high * shape,
    high,
  };
};

/** The compass direction under a point of the picture, each from -1 to 1. */
export const bearingAt = (sight: Sight, across: number, above: number): number => {
  const [x, , z] = [0, 1, 2].map(
    (i) =>
      (sight.ahead[i] as number) +
      (sight.right[i] as number) * across * sight.wide +
      (sight.up[i] as number) * above * sight.high,
  ) as [number, number, number];
  return (((Math.atan2(x, -z) / RAD) % 360) + 360) % 360;
};
