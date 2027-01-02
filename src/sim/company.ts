import type { Place } from '../content/places.ts';
import { isLand, isNew } from './land.ts';
import { hash, smoothstep } from './random.ts';
import { SALT } from './salts.ts';
import { along, shift } from './sphere.ts';
import type { Voyage } from './types.ts';
import { monthOf } from './winds.ts';

export const KINDS = ['ice', 'ship', 'whales', 'dolphins', 'birds', 'weed'] as const;
export type Company = (typeof KINDS)[number];

/** Something in sight on the sea. Like the outlook, it says nothing of where on Earth it is. */
export interface Seen {
  readonly kind: Company;
  /** Stays the same while it stays in sight. */
  readonly seed: number;
  readonly bearing: number;
  readonly miles: number;
  /** The way a ship or a whale is going. */
  readonly heading: number;
  /** How many there are, or how thick the weed is, from 0 to 1. */
  readonly many: number;
}

/** Each sort of thing stays about this many days. */
const STAYS: Readonly<Record<Company, number>> = {
  ice: 2,
  ship: 2,
  whales: 2,
  dolphins: 2,
  birds: 3,
  weed: 3,
};

/** Icebergs south of 48° north in each month, as a share of April's: see docs/.../reference/sea.md. */
const ICE_MONTHS = [0.03, 0.09, 0.37, 1, 0.96, 0.6, 0.16, 0.03, 0.01, 0.01, 0.01, 0.02] as const;
/** How likely ice is to be in sight. It leaves Greenland all year, and comes south down the coast of Labrador. */
export const iceAt = ([lat, lon]: Place, month: number): number => {
  const south = ICE_MONTHS[Math.floor(month) % 12] as number;
  const stream = smoothstep(-62, -57, lon) * (1 - smoothstep(-46, -41, lon));
  const banks = smoothstep(41.5, 47, lat) * (1 - smoothstep(51, 55, lat)) * stream * south;
  const north = smoothstep(51, 57, lat) * smoothstep(-66, -60, lon) * (1 - smoothstep(-42, -36, lon));
  // Strays have been met as far south as 31 degrees. They are far commoner here than they were: see the docs.
  const strays =
    smoothstep(31, 37, lat) *
    (1 - smoothstep(50, 54, lat)) *
    smoothstep(-70, -62, lon) *
    (1 - smoothstep(-32, -22, lon));
  return Math.min(0.85, Math.max(strays * (0.22 + 0.2 * south), banks * 0.8 + north * (0.3 + 0.55 * south)));
};
/** How thick the floating weed is in the Sargasso Sea, from 0 to 1. */
export const weedAt = ([lat, lon]: Place): number =>
  smoothstep(18, 23, lat) *
  (1 - smoothstep(32, 37, lat)) *
  smoothstep(-74, -69, lon) *
  (1 - smoothstep(-40, -31, lon));

const LOOKS = Array.from({ length: 12 }, (_, i) => i * 30);
/** Miles to the nearest land out of those tried, and whether it is a coast that Europe's ships go to. */
const landBy = (at: Place): { readonly miles: number; readonly known: boolean } => {
  for (const miles of [0, 12, 25, 45, 70, 100])
    for (const bearing of LOOKS) {
      const there = shift(at, ...along(bearing, miles));
      if (isLand(there)) return { miles, known: !isNew(there) };
    }
  return { miles: Number.POSITIVE_INFINITY, known: false };
};

/** All that there is to see on the water. It follows from the place, the season and the seed, and changes nothing. */
export const companyOf = ({
  seed,
  day,
  leaves,
  truth,
  ashore,
  course,
}: Pick<Voyage, 'seed' | 'day' | 'leaves' | 'truth' | 'ashore' | 'course'>): readonly Seen[] => {
  const month = monthOf(leaves + day);
  const land = landBy(truth);
  const [lat] = truth;
  const weed = ashore ? 0 : weedAt(truth);
  const likely: Readonly<Record<Company, number>> = {
    ice: ashore ? 0 : iceAt(truth, month),
    // Nobody from Europe sailed beyond the islands it knew.
    ship: !land.known ? 0 : ashore ? 0.95 : land.miles <= 25 ? 0.7 : land.miles <= 70 ? 0.45 : 0.15,
    whales: ashore ? 0 : 0.14 + 0.16 * smoothstep(30, 45, Math.abs(lat)),
    dolphins: ashore ? 0 : 0.26,
    birds: land.miles <= 25 ? 0.95 : land.miles <= 100 ? 0.65 : 0.3,
    weed: weed > 0.05 ? 0.35 + 0.6 * weed : 0,
  };
  return KINDS.flatMap((kind, i): readonly Seen[] => {
    const spell = Math.floor((day + i) / STAYS[kind]);
    const roll = (n: number) => hash(seed, spell, i * 16 + n, SALT.company);
    if (roll(0) >= likely[kind]) return [];
    const most = { ice: 5, ship: ashore ? 3 : 2, whales: 3, dolphins: 7, birds: 9, weed: 1 }[kind];
    const many = kind === 'weed' ? weed * (0.5 + 0.5 * roll(1)) : 1 + Math.floor(roll(1) ** 1.3 * most);
    return [
      {
        kind,
        seed: Math.floor(roll(2) * 1e6),
        // Most are ahead, since things astern have been passed.
        bearing: (course + (roll(3) - 0.5) * 200 + 360) % 360,
        miles:
          { ice: 0.16, ship: 0.1, whales: 0.04, dolphins: 0, birds: 0, weed: 0 }[kind] +
          { ice: 0.35, ship: 0.4, whales: 0.08, dolphins: 0, birds: 0, weed: 0 }[kind] * roll(4) ** 2,
        heading: Math.floor(roll(5) * 360),
        many: kind === 'birds' && land.miles > 100 ? Math.min(3, many) : many,
      },
    ];
  });
};
