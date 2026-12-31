import type { Place } from '../content/places.ts';
import { onTheQuay } from './crew.ts';
import { doubt } from './reckoning.ts';
import { type ShoreView, seenAshore } from './shores.ts';
import type { Sailor, Voyage } from './types.ts';
import { type Wind, windAt } from './winds.ts';

/**
 * What the people aboard can know. The screens and the automatic captain get only this, so neither can use the ship's
 * real position. The seed is left out too, since everything hidden could be worked out from it.
 */
export type Known = Omit<Voyage, 'truth' | 'trueTrack' | 'surveyed' | 'landings' | 'seed'> & {
  readonly wind: Wind;
  /** What there is to see on a new shore. */
  readonly shore?: ShoreView;
  /** People who would sign on here. */
  readonly quay: readonly Sailor[];
  readonly doubt: { readonly north: number; readonly east: number };
};

export const known = ({
  truth,
  trueTrack: _,
  surveyed: __,
  landings: ___,
  seed,
  ...rest
}: Voyage): Known => ({
  ...rest,
  wind: windAt(seed, rest.leaves + rest.day, truth),
  ...(rest.ashore === 'new' ? { shore: seenAshore({ ...rest, truth }) } : {}),
  quay: rest.ashore && rest.ashore !== 'new' ? onTheQuay(seed, rest.ashore, rest.signed) : [],
  doubt: doubt(rest.reckoning),
});

/** The real track, once the voyage is over and there is nothing left to give away. */
export const revealed = (voyage: Voyage): readonly Place[] | undefined =>
  voyage.ended ? voyage.trueTrack : undefined;
