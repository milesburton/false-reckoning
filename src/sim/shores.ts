import type { Place } from '../content/places.ts';
import { SHORES, type ShoreId, shoreHolding } from '../content/shores.ts';
import { landNear } from './land.ts';
import { milesBetween } from './sphere.ts';
import type { Voyage } from './types.ts';
import { monthOf } from './winds.ts';

/** Which shore a ship lies off, judged by the nearest land. Gives away where she is, so only the simulation may ask. */
export const shoreAt = (at: Place): ShoreId =>
  shoreHolding(
    landNear(at, 6).reduce<{ readonly place: Place; readonly miles: number }>(
      (best, place) => {
        const miles = milesBetween(at, place);
        return miles < best.miles ? { place, miles } : best;
      },
      { place: at, miles: Number.POSITIVE_INFINITY },
    ).place,
  );

/** May to October, when people of the north are on the coast. */
const isWarm = (date: number): boolean => monthOf(date) >= 4 && monthOf(date) < 10;

export interface ShoreView {
  /** What there is to see. */
  readonly text: string;
  /** Nobody comes to meet the ship. */
  readonly quiet: boolean;
  readonly empty: boolean;
}
export const seenAshore = ({ truth, leaves, day }: Pick<Voyage, 'truth' | 'leaves' | 'day'>): ShoreView => {
  const { seen, winter, quiet, empty } = SHORES[shoreAt(truth)];
  const gone = winter !== undefined && !isWarm(leaves + day);
  return { text: gone ? winter : seen, quiet: gone || quiet === true, empty: empty === true };
};

/** Every shore she came to, once the voyage is over and there is nothing left to give away. */
export const landedOn = (voyage: Voyage): readonly ShoreId[] =>
  voyage.ended ? [...new Set(voyage.landings)] : [];
