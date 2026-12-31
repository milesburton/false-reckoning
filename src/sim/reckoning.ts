import type { Place } from '../content/places.ts';
import { hash } from './random.ts';
import { SALT } from './salts.ts';
import { along, shift } from './sphere.ts';

/** Where the pilot believes the ship is, and what has gone into the guess since it was last sure. */
export interface Reckoning {
  readonly at: Place;
  /** Miles made and days passed since each was last put right. */
  readonly north: { readonly miles: number; readonly days: number; readonly start: number };
  readonly east: { readonly miles: number; readonly days: number; readonly start: number };
}

/** How far out the pilot's guesses run. Invented, and tuned for play. */
const LOG = 0.08;
const DAILY = 7;
const UNSEEN = 8;
export const SIGHT = 35;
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
  east: doubtOf(reckoning.east),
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

export const clearNight = (seed: number, day: number, stormy: boolean, pilot: boolean): boolean =>
  !stormy && hash(seed, day, SALT.sky) < (pilot ? 0.55 : 0.2);

/** A sight of the stars puts right how far north she is. It says nothing of how far west. */
export const takeSight = (reckoning: Reckoning, truth: Place, seed: number, day: number): Reckoning =>
  doubt(reckoning).north <= SIGHT
    ? reckoning
    : {
        ...reckoning,
        at: [truth[0] + (SIGHT * spread(seed, day, SALT.sight)) / 60, reckoning.at[1]],
        north: { miles: 0, days: 0, start: SIGHT },
      };
