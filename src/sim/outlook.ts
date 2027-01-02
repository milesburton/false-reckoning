import { PLACES, type Place } from '../content/places.ts';
import { along, shift } from './sphere.ts';
import type { Voyage } from './types.ts';

/** The shape of the land, from outside the simulation. It is asked about places and answers only to the simulation. */
export interface Relief {
  /** Metres above the sea, below 0 for its depth, or nothing if that part is still on its way. */
  readonly metres: (lat: number, lon: number) => number | undefined;
  /** Red, green and blue in one number. */
  readonly colour: (lat: number, lon: number) => number;
}

/** Directions looked in, and distances along each. */
export const SPOKES = 1440;
export const RINGS = 176;
/** Miles to the nearest and the furthest ring. */
const NEAREST = 0.4;
export const FURTHEST = 46;
export const ringAt = (ring: number): number => NEAREST * (FURTHEST / NEAREST) ** (ring / (RINGS - 1));

/** What can be seen from the ship, by bearing and distance. It says nothing of where on Earth that is. */
export interface Outlook {
  /** Metres for each spoke of each ring, from the nearest ring outwards. */
  readonly metres: Float32Array;
  /** Red, green, blue and nothing for the same. */
  readonly colours: Uint8Array;
  /** What sort of trees grow there, as anybody looking would see. */
  readonly growth: 'palms' | 'broad' | 'firs';
  /** Miles to the nearest land, and its bearing. */
  readonly nearest: { readonly miles: number; readonly bearing: number };
}

const TURN = Math.PI / 180;
/** Ships keep this many miles off a coast unless they are at anchor. */
const OFFING = 1.6;
const ANCHORAGE = 0.7;

const isClear = (relief: Relief, at: Place, miles: number): boolean =>
  (relief.metres(at[0], at[1]) ?? 0) <= 0 &&
  Array.from({ length: 24 }, (_, i) => shift(at, ...along(i * 15, miles * (i % 2 ? 1 : 0.5)))).every(
    ([lat, lon]) => (relief.metres(lat, lon) ?? 0) <= 0,
  );

/** The first place found working outwards that passes a test. */
const closest = (from: Place, miles: number, test: (at: Place) => boolean): Place | undefined => {
  for (let far = 0; far <= miles; far += 0.4)
    for (let bearing = 0; bearing < 360; bearing += far === 0 ? 360 : 7.5) {
      const at = shift(from, ...along(bearing, far));
      if (test(at)) return at;
    }
  return undefined;
};

/** The simulation draws land in squares six miles across, so she may seem to be on a real beach, or anchored far out. */
const standing = ({ ashore, truth }: Voyage, relief: Relief): Place => {
  if (!ashore) return closest(truth, 14, (at) => isClear(relief, at, OFFING)) ?? truth;
  const port = ashore === 'new' ? truth : PLACES[ashore].at;
  const beach = closest(port, 30, ([lat, lon]) => (relief.metres(lat, lon) ?? 0) > 0) ?? port;
  return closest(beach, 20, (at) => isClear(relief, at, ANCHORAGE)) ?? port;
};

/** Gives water beside land the colour of that land, so that a shore does not fade to black. */
const dyeShallows = (metres: Float32Array, colours: Uint8Array): void => {
  for (let ring = 0; ring < RINGS; ring++)
    for (let spoke = 0; spoke < SPOKES; spoke++) {
      const i = ring * SPOKES + spoke;
      if ((metres[i] as number) > 0) continue;
      for (const r of [ring, ring + 1, ring - 1])
        for (const s of [spoke, spoke + 1, spoke - 1]) {
          const j = r * SPOKES + ((s + SPOKES) % SPOKES);
          if ((metres[j] ?? 0) > 0) colours.copyWithin(i * 4, j * 4, j * 4 + 3);
        }
    }
};
const growthAt = (lat: number): Outlook['growth'] =>
  Math.abs(lat) < 30 ? 'palms' : Math.abs(lat) < 45 ? 'broad' : 'firs';

/** Nothing at all unless the lookout has already called land, so that the picture never says more than the log. */
export const outlook = (voyage: Voyage, relief: Relief): Outlook | 'waiting' | undefined => {
  if (!voyage.sight && !voyage.ashore) return undefined;
  const corners = [0, 45, 90, 135, 180, 225, 270, 315].map((bearing) =>
    shift(voyage.truth, ...along(bearing, FURTHEST * 1.5)),
  );
  // Asks for every piece that may be needed, before any is used.
  const answers = [voyage.truth, ...corners].map(([lat, lon]) => relief.metres(lat, lon));
  if (answers.includes(undefined)) return 'waiting';

  const [lat0, lon0] = standing(voyage, relief);
  const metres = new Float32Array(SPOKES * RINGS);
  const colours = new Uint8Array(SPOKES * RINGS * 4);
  const stretch = 1 / (60 * Math.cos(lat0 * TURN));
  let nearest = { miles: Number.POSITIVE_INFINITY, bearing: 0 };
  for (let ring = 0; ring < RINGS; ring++) {
    const miles = ringAt(ring);
    for (let spoke = 0; spoke < SPOKES; spoke++) {
      const bearing = (spoke / SPOKES) * 360;
      const lat = lat0 + (Math.cos(bearing * TURN) * miles) / 60;
      const lon = lon0 + Math.sin(bearing * TURN) * miles * stretch;
      const i = ring * SPOKES + spoke;
      const high = relief.metres(lat, lon) ?? 0;
      metres[i] = high;
      if (high <= 0) continue;
      if (miles < nearest.miles) nearest = { miles, bearing };
      const colour = relief.colour(lat, lon);
      colours[i * 4] = colour >> 16;
      colours[i * 4 + 1] = (colour >> 8) & 255;
      colours[i * 4 + 2] = colour & 255;
    }
  }
  dyeShallows(metres, colours);
  return { metres, colours, growth: growthAt(lat0), nearest };
};
