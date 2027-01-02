import type { Place } from '../content/places.ts';
import { hash } from './random.ts';
import { SALT } from './salts.ts';
import { along, offset, shift } from './sphere.ts';
import type { Wind } from './winds.ts';

/** Where the pilot believes the ship is, and what has gone into the guess since it was last sure. */
export interface Reckoning {
  readonly at: Place;
  /** Miles made and days passed since each was last put right. */
  readonly north: { readonly miles: number; readonly days: number; readonly start: number };
  readonly east: {
    readonly miles: number;
    readonly days: number;
    readonly start: number;
    /** Miles of doubt taken off by comparing counts. */
    readonly settled?: number;
  };
}

/** How far out the pilot's guesses run. Invented, and tuned for play. */
const LOG = 0.08;
const DAILY = 7;
const UNSEEN = 8;
/** Miles a star sight may be out: with a pilot to take it, and without. */
export const SIGHT = { pilot: 60, others: 100 } as const;
const KNOWN = 4;

/** A bell-shaped random number: mostly within 1 of 0. */
const spread = (...parts: readonly number[]): number =>
  Math.sqrt(-2 * Math.log(1 - hash(...parts, 0) * 0.9999)) * Math.cos(2 * Math.PI * hash(...parts, 1));

export const certain = (at: Place): Reckoning => ({
  at,
  north: { miles: 0, days: 0, start: KNOWN },
  east: { miles: 0, days: 0, start: KNOWN },
});

const doubtOf = ({ miles, days, start }: Reckoning['north']): number =>
  Math.hypot(start, LOG * miles, DAILY * Math.sqrt(days), UNSEEN * days);

/** Likely error in miles north or south, and east or west. She is within twice these about nine times in ten. */
export const doubt = (reckoning: Reckoning): { readonly north: number; readonly east: number } => ({
  north: doubtOf(reckoning.north),
  east: doubtOf(reckoning.east) - (reckoning.east.settled ?? 0),
});

/** The pilot judges speed by eye, and judges it wrong the same way all voyage. */
export const reckon = (
  { at, north, east }: Reckoning,
  seed: number,
  day: number,
  course: number,
  miles: number,
): Reckoning => {
  const [up, across] = along(course, miles * (1 + LOG * spread(seed, SALT.logError)));
  const [n, e] = [
    up + DAILY * spread(seed, day, SALT.driftNorth),
    across + DAILY * spread(seed, day, SALT.driftEast),
  ];
  return {
    at: shift(at, n, e),
    north: { ...north, miles: north.miles + up, days: north.days + 1 },
    east: { ...east, miles: east.miles + across, days: east.days + 1 },
  };
};

/** How much of the sky must be clear for a sight. A pilot can do with less. */
const GAP = { pilot: 0.5, others: 0.78 };
export const clearNight = (seed: number, day: number, wind: Wind, pilot: boolean): boolean => {
  if (wind.kind === 'storm') return false;
  const roll = hash(seed, day, SALT.sky);
  if (wind.cloud === undefined) return roll < (pilot ? 0.55 : 0.2);
  return 1 - wind.cloud + (roll - 0.5) * 0.4 > (pilot ? GAP.pilot : GAP.others);
};

/** A sight of the stars puts right how far north she is. It says nothing of how far west. */
export const takeSight = (
  reckoning: Reckoning,
  truth: Place,
  seed: number,
  day: number,
  pilot: boolean,
): Reckoning => {
  const error = pilot ? SIGHT.pilot : SIGHT.others;
  // No use unless it is better than the guess they have already.
  return doubt(reckoning).north <= error
    ? reckoning
    : {
        ...reckoning,
        at: [truth[0] + (error * spread(seed, day, SALT.sight)) / 60, reckoning.at[1]],
        north: { miles: 0, days: 0, start: error },
      };
};

/** How far towards the other counts the pilot moves, and how much doubt is then left. They share the same unfelt currents, so it is never much. */
const HEED = 0.4;
const LEFT = 0.8;
/** Puts the pilot's guess beside the others aboard, each made apart. It brings the ship's place west or east nearer the truth, on the whole. */
export const compareCounts = (reckoning: Reckoning, truth: Place, seed: number, day: number): Reckoning => {
  const { east } = doubt(reckoning);
  const [, out] = offset(reckoning.at, truth);
  const others = out + east * spread(seed, day, SALT.compare);
  return {
    ...reckoning,
    at: shift(reckoning.at, 0, others * HEED),
    east: { ...reckoning.east, settled: (reckoning.east.settled ?? 0) + east * (1 - LEFT) },
  };
};
