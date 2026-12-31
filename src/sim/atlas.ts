import type { Place, TownId } from '../content/places.ts';
import type { Ending, Voyage } from './types.ts';
import { monthOf } from './winds.ts';

/** Where a wind was met, by the pilot's guess, and which way it blew: miles count for nothing here, only strength. */
export interface WindNote {
  readonly at: Place;
  /** 0 is January. */
  readonly month: number;
  readonly east: number;
  readonly north: number;
  /** Days this rests on. */
  readonly days: number;
}

/** All that is left of a ship that did not bring her chart home. */
export interface Rumour {
  readonly from: TownId;
  readonly course: number;
  readonly month: number;
  readonly how: Ending;
}

/** What a captain carries from the voyages before. Mistakes and all. */
export interface Charts {
  /** Voyages before this one, and how many of them brought a chart home. */
  readonly voyages: number;
  readonly returned: number;
  readonly land: readonly Place[];
  readonly winds: readonly WindNote[];
  readonly rumours: readonly Rumour[];
}

interface Coast {
  /** Which piece of coast it really is. Never leaves the atlas: see `chartsFrom`. */
  readonly square: Place;
  readonly at: Place;
  /** How far the average is to be trusted. */
  readonly weight: number;
}
export interface Atlas extends Omit<Charts, 'land'> {
  readonly coast: readonly Coast[];
}

export const NO_CHARTS: Charts = { voyages: 0, returned: 0, land: [], winds: [], rumours: [] };
export const EMPTY: Atlas = { voyages: 0, returned: 0, coast: [], winds: [], rumours: [] };
const MOST_RUMOURS = 5;
/** Degrees across each part of the sea for which winds are remembered. */
export const CELL = 4;

/** What may be put aboard: where the coast is believed to be, and nothing of where it is. */
export const chartsFrom = ({ coast, ...rest }: Atlas): Charts => ({ ...rest, land: coast.map((c) => c.at) });

const to = (n: number, places: number): number => Number(n.toFixed(places));
const mean = (a: number, b: number, share: number): number => a + (b - a) * share;

/** The same coast seen again is drawn at the average, leaning towards the pilot who was surer. */
const withCoast = (atlas: Atlas, voyage: Voyage): readonly Coast[] => {
  const weight = 1e4 / Math.max(1, voyage.coastDoubt) ** 2;
  const all = new Map(atlas.coast.map((c) => [String(c.square), c]));
  voyage.surveyed.forEach((square, i) => {
    const at = voyage.coast[i] as Place;
    const old = all.get(String(square));
    const share = weight / (weight + (old?.weight ?? 0));
    all.set(String(square), {
      square,
      at: old ? [to(mean(old.at[0], at[0], share), 2), to(mean(old.at[1], at[1], share), 2)] : at,
      weight: to(weight + (old?.weight ?? 0), 4),
    });
  });
  return [...all.values()];
};

const middle = (n: number): number => (Math.floor(n / CELL) + 0.5) * CELL;
const withWinds = (atlas: Atlas, voyage: Voyage): readonly WindNote[] => {
  const key = (w: WindNote) => `${w.at} ${w.month}`;
  const all = new Map(atlas.winds.map((w) => [key(w), w]));
  for (const { at, month, east, north } of voyage.winds) {
    const met: WindNote = { at: [middle(at[0]), middle(at[1])], month, east, north, days: 1 };
    const old = all.get(key(met));
    const days = (old?.days ?? 0) + 1;
    all.set(
      key(met),
      old
        ? {
            ...old,
            east: to(mean(old.east, east, 1 / days), 3),
            north: to(mean(old.north, north, 1 / days), 3),
            days,
          }
        : met,
    );
  }
  return [...all.values()];
};

export const cameHome = (voyage: Pick<Voyage, 'ended'>): boolean =>
  voyage.ended?.how === 'home' || voyage.ended?.how === 'empty-handed';

/** Adds a finished voyage. A chart must come home to be of use. A ship that does not leaves only a rumour, unless a barrel is found. */
export const remember = (atlas: Atlas, voyage: Voyage): Atlas => {
  const { ended, lastSeen } = voyage;
  if (!ended) return atlas;
  const half = <T>(all: readonly T[]): readonly T[] => all.filter((_, i) => i % 2 === 0);
  // A barrel holds what could be copied in a storm: half the coast, and none of the winds.
  const coast =
    !cameHome(voyage) && voyage.barrel
      ? withCoast(atlas, { ...voyage, coast: half(voyage.coast), surveyed: half(voyage.surveyed) })
      : atlas.coast;
  if (cameHome(voyage))
    return {
      ...atlas,
      voyages: atlas.voyages + 1,
      returned: atlas.returned + 1,
      coast: withCoast(atlas, voyage),
      winds: withWinds(atlas, voyage),
    };
  const rumour: readonly Rumour[] = lastSeen
    ? [
        {
          from: lastSeen.town,
          course: lastSeen.course,
          month: Math.floor(monthOf(voyage.leaves + lastSeen.day)),
          how: ended.how,
        },
      ]
    : [];
  return {
    ...atlas,
    coast,
    voyages: atlas.voyages + 1,
    rumours: [...atlas.rumours, ...rumour].slice(-MOST_RUMOURS),
  };
};

/** Winds met near this time of year, one for each part of the sea. */
export const windsNear = (winds: readonly WindNote[], month: number): readonly WindNote[] => {
  const near = winds.filter((w) => [0, 1, 11].includes((w.month - Math.floor(month) + 12) % 12));
  return Object.values(Object.groupBy(near, (w) => String(w.at))).map((group = []) => {
    const days = group.reduce((sum, w) => sum + w.days, 0);
    const over = (part: 'east' | 'north') => group.reduce((sum, w) => sum + w[part] * w.days, 0) / days;
    return { ...(group[0] as WindNote), east: over('east'), north: over('north'), days };
  });
};
