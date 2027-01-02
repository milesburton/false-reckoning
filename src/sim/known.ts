import type { Place } from '../content/places.ts';
import { onTheQuay } from './crew.ts';
import { doubt } from './reckoning.ts';
import { type ShoreView, seenAshore } from './shores.ts';
import type { Sailor, Voyage } from './types.ts';
import { swellFrom } from './weather.ts';
import { type Wind, windAt } from './winds.ts';

/**
 * What the people aboard can know. The screens and the automatic captain get only this, so neither can use the ship's
 * real position. The seed and the year of the weather are left out too, since what is
 * hidden could be worked out from them.
 */
export type Known = Omit<Voyage, 'truth' | 'trueTrack' | 'surveyed' | 'landings' | 'seed' | 'year'> & {
  readonly wind: Wind;
  /** Where a long swell runs from, with heavy weather behind it. */
  readonly swell?: number;
  /** What there is to see on a new shore. */
  readonly shore?: ShoreView;
  /** People who would sign on here. */
  readonly quay: readonly Sailor[];
  readonly doubt: { readonly north: number; readonly east: number };
};

const weatherNow = (
  seed: number,
  year: number | undefined,
  { leaves, day, ashore }: Pick<Voyage, 'leaves' | 'day' | 'ashore'>,
  truth: Place,
): Pick<Known, 'wind' | 'swell'> => {
  const date = leaves + day;
  const wind = windAt({ seed, ...(year === undefined ? {} : { year }) }, date, truth);
  const swell = year === undefined || ashore ? undefined : swellFrom(year, date, truth);
  return swell === undefined ? { wind } : { wind, swell };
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
  ...(rest.ashore === 'new' ? { shore: seenAshore({ ...rest, truth }) } : {}),
  quay: rest.ashore && rest.ashore !== 'new' ? onTheQuay(seed, rest.ashore, rest.signed) : [],
  doubt: doubt(rest.reckoning),
});

/** The real track, once the voyage is over and there is nothing left to give away. */
export const revealed = (voyage: Voyage): readonly Place[] | undefined =>
  voyage.ended ? voyage.trueTrack : undefined;
