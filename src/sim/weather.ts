import type { Place } from '../content/places.ts';
import { DAYS, GRID, LENGTH, SPOTS, unpacked, YEARS } from '../weather-format.ts';
import { clamp, hash } from './random.ts';
import { SALT } from './salts.ts';
import { along, shift } from './sphere.ts';

/** A day's recorded weather at one place. Speeds are in metres a second. */
export interface Weather {
  readonly east: number;
  readonly north: number;
  /** The strongest wind of the day. */
  readonly height: number;
  /** The share of the sky covered. */
  readonly cloud: number;
  /** Millimetres. */
  readonly rain: number;
}

/** The records, which are too big to hold unless wanted. They never change, so the same voyage is always the same. */
const shelf = new Map<number, Uint8Array>();
export const shelve = (year: number, bytes: Uint8Array): void => {
  if (bytes.length !== LENGTH) throw new Error(`The weather of ${year} is damaged`);
  shelf.set(year, bytes);
};
export const isShelved = (year: number): boolean => shelf.has(year);

/** The real year whose weather a voyage meets. */
export const yearFor = (seed: number): number =>
  YEARS[Math.floor(hash(seed, SALT.year) * YEARS.length)] ?? YEARS[0];

/** The records begin on 1 March. */
const FIRST = 59;
const pageFor = (date: number): number => {
  const day = Math.max(0, date - FIRST);
  // A voyage longer than the records meets the same season again.
  return day < DAYS ? day : DAYS - 365 + ((day - DAYS) % 365);
};

export const weatherAt = (year: number, date: number, [lat, lon]: Place): Weather => {
  const bytes = shelf.get(year);
  if (!bytes) throw new Error(`The weather of ${year} has not been fetched`);
  const y = clamp((lat - GRID.south) / GRID.step, 0, GRID.high - 1.001);
  const x = clamp((lon - GRID.west) / GRID.step, 0, GRID.wide - 1.001);
  const [row, col] = [Math.floor(y), Math.floor(x)];
  const [v, u] = [y - row, x - col];
  const spot = pageFor(date) * SPOTS + row * GRID.wide + col;
  const read = (kind: number, meaning: (n: number) => number): number => {
    const at = (i: number) => meaning(bytes[kind * DAYS * SPOTS + spot + i] as number);
    return (at(0) * (1 - u) + at(1) * u) * (1 - v) + (at(GRID.wide) * (1 - u) + at(GRID.wide + 1) * u) * v;
  };
  const [east, north] = [read(0, unpacked.wind), read(1, unpacked.wind)];
  return {
    east,
    north,
    height: Math.hypot(east, north) + read(2, unpacked.gust),
    cloud: read(3, unpacked.cloud),
    rain: read(4, unpacked.rain),
  };
};

/** Metres a second at which the sea is a danger to a small ship: the start of force 7. */
export const STORM = 14;
/** Miles off at which weather is strong enough to send its swell ahead of it. */
const REACH = [250, 400, 550] as const;
/** Metres a second that make a swell worth warning of. */
export const HEAVY = 16;
export interface Swell {
  readonly from: number;
  /** How hard it blows there, in metres a second. */
  readonly metres: number;
}
/** The swell from the worst weather within reach. A storm overhead drowns out any other. */
export const swellFrom = (year: number, date: number, at: Place): Swell | undefined => {
  if (weatherAt(year, date, at).height >= STORM) return undefined;
  const worst = REACH.flatMap((miles) =>
    Array.from({ length: 16 }, (_, i) => {
      const bearing = i * 22.5;
      const there = weatherAt(year, date, shift(at, ...along(bearing, miles)));
      return { from: bearing, metres: there.height };
    }),
  ).reduce((a, b) => (b.metres > a.metres ? b : a));
  return worst;
};
