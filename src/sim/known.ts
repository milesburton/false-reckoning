import type { Place } from '../content/places.ts';
import { companyOf, type Seen } from './company.ts';
import { onTheQuay } from './crew.ts';
import { milesSeen } from './murk.ts';
import { hash, noise } from './random.ts';
import { doubt } from './reckoning.ts';
import { SALT } from './salts.ts';
import { type ShoreView, seenAshore } from './shores.ts';
import type { Sailor, Voyage } from './types.ts';
import { type Swell, swellFrom } from './weather.ts';
import { type Wind, windAt } from './winds.ts';

/**
 * What the people aboard can know. The screens and the automatic captain get only this, so neither can use the ship's
 * real position. The seed and the year of the weather are left out too, since what is
 * hidden could be worked out from them.
 */
export type Known = Omit<Voyage, 'truth' | 'trueTrack' | 'surveyed' | 'landings' | 'seed' | 'year'> & {
  readonly wind: Wind;
  /** The long swell from weather elsewhere. */
  readonly swell?: Swell;
  /** Miles that can be seen, and what there is to see on the water. */
  readonly clear: number;
  readonly company: readonly Seen[];
  /** The day's own chance, from 0 to 1, for choosing how the sky looks. */
  readonly light: number;
  /** What there is to see on a new shore. */
  readonly shore?: ShoreView;
  /** People who would sign on here. */
  readonly quay: readonly Sailor[];
  readonly doubt: { readonly north: number; readonly east: number };
};

/** A swell for voyages without records, which changes over some days. */
const madeUp = (seed: number, date: number): Swell => {
  const wander = (row: number) => noise(seed + SALT.swell * 7919, date / 4, row + 0.5);
  return { from: 250 + 140 * wander(0), metres: 5 + 9 * wander(3) };
};
const weatherNow = (
  seed: number,
  year: number | undefined,
  { leaves, day, ashore }: Pick<Voyage, 'leaves' | 'day' | 'ashore'>,
  truth: Place,
): Pick<Known, 'wind' | 'swell' | 'clear'> => {
  const date = leaves + day;
  const wind = windAt({ seed, ...(year === undefined ? {} : { year }) }, date, truth);
  const clear = milesSeen(seed, date, truth, wind);
  if (ashore) return { wind, clear };
  const swell = year === undefined ? madeUp(seed, date) : swellFrom(year, date, truth);
  return swell === undefined ? { wind, clear } : { wind, clear, swell };
};

export const known = ({
  truth,
  trueTrack: _,
  surveyed: __,
  landings: ___,
  seed,
  year,
  ...rest
}: Voyage): Known => ({
  ...rest,
  ...weatherNow(seed, year, rest, truth),
  company: companyOf({ ...rest, seed, truth }),
  light: hash(seed, rest.day, SALT.light),
  ...(rest.ashore === 'new' ? { shore: seenAshore({ ...rest, truth }) } : {}),
  quay: rest.ashore && rest.ashore !== 'new' ? onTheQuay(seed, rest.ashore, rest.signed) : [],
  doubt: doubt(rest.reckoning),
});

/** The real track, once the voyage is over and there is nothing left to give away. */
export const revealed = (voyage: Voyage): readonly Place[] | undefined =>
  voyage.ended ? voyage.trueTrack : undefined;
