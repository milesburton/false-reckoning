import type { Place } from '../content/places.ts';
import records from '../content/winds.json' with { type: 'json' };
import { clamp, hash, noise, smoothstep } from './random.ts';
import { SALT } from './salts.ts';
import { angleBetween, turn } from './sphere.ts';
import { STORM, weatherAt } from './weather.ts';

export interface Wind {
  /** The direction it blows from. */
  readonly from: number;
  /** 0 is a flat calm, 1 is a gale. */
  readonly strength: number;
  readonly kind: 'calm' | 'fair' | 'storm';
  /** Metres a second, for the height of the sea: the day's average, or its strongest in a storm. */
  readonly metres: number;
  /** The share of the sky covered, and millimetres of rain, where they were recorded. */
  readonly cloud?: number;
  readonly rain?: number;
}

/** Dates are counted from 1 January. The game never names the year. */
const START = Date.UTC(1491, 0, 1);
export const dateOf = (date: number): Date => new Date(START + date * 86_400_000);
/** 0 is January, with fractions for the days. */
export const monthOf = (date: number): number => {
  const now = dateOf(date);
  return now.getUTCMonth() + (now.getUTCDate() - 1) / 31;
};

/** Metres a second that count as a gale. */
const GALE = 10;
const { west, south, step, wide, high, winds } = records;
const recorded = (month: number, row: number, col: number, part: number): number =>
  (winds[(((month * high + row) * wide + col) * 3 + part) as number] as number) / 10 / GALE;

/** What the records say for a place and time of year: the average wind to the east and north, and its usual strength. */
export const climateAt = ([lat, lon]: Place, month: number): readonly [number, number, number] => {
  const [y, x] = [clamp((lat - south) / step, 0, high - 1.001), clamp((lon - west) / step, 0, wide - 1.001)];
  // Each month's figure stands for the middle of that month.
  const m = (month + 11.5) % 12;
  const [row, col, now] = [Math.floor(y), Math.floor(x), Math.floor(m)];
  const between = (part: number): number =>
    [0, 1].reduce(
      (sum, dm) =>
        sum +
        [0, 1].reduce(
          (rows, dr) =>
            rows +
            [0, 1].reduce(
              (cols, dc) =>
                cols +
                recorded((now + dm) % 12, row + dr, col + dc, part) *
                  Math.abs(1 - dm - (m - now)) *
                  Math.abs(1 - dr - (y - row)) *
                  Math.abs(1 - dc - (x - col)),
              0,
            ),
          0,
        ),
      0,
    );
  return [between(0), between(1), between(2)];
};

const fromOf = (east: number, north: number): number => turn((Math.atan2(east, north) * 180) / Math.PI + 180);
const CALM = 0.14;

const recordedWind = (year: number, date: number, at: Place): Wind => {
  const { east, north, height, cloud, rain } = weatherAt(year, date, at);
  const strength = clamp(Math.hypot(east, north) / GALE, 0.04, 0.95);
  const storm = height >= STORM;
  return {
    from: fromOf(east, north),
    strength: storm ? 1 : strength,
    kind: storm ? 'storm' : strength < CALM ? 'calm' : 'fair',
    metres: storm ? height : Math.hypot(east, north),
    cloud,
    rain,
  };
};
/** Made from monthly averages, for voyages begun before there were records, or when those cannot be fetched. */
const averageWind = (seed: number, date: number, at: Place): Wind => {
  const [meanEast, meanNorth, usual] = climateAt(at, monthOf(date));
  // Where the usual strength is well above the average, the wind often changes its mind.
  const fickle = Math.sqrt(Math.max(0, usual ** 2 - meanEast ** 2 - meanNorth ** 2));
  const gust = (salt: number, row: number) => noise(seed + salt * 7919, date / 3, row + 0.5) - 0.5;
  const east = meanEast + gust(SALT.windTurn, 0) * fickle * GUST;
  const north = meanNorth + gust(SALT.windTurn, 3) * fickle * GUST;
  const strength = clamp(Math.hypot(east, north) + gust(SALT.windSpeed, 0) * 0.2, 0.04, 0.95);
  const storm = strength > 0.45 && hash(seed, date, SALT.storm) < (Math.abs(at[0]) > 33 ? 0.075 : 0.025);
  return {
    from: fromOf(east, north),
    strength: storm ? 1 : strength,
    kind: storm ? 'storm' : strength < CALM ? 'calm' : 'fair',
    metres: storm ? STORM + 2 : strength * GALE,
  };
};
const GUST = 3;

/** Today's wind at a place. */
export const windAt = (
  { seed, year }: { readonly seed: number; readonly year?: number },
  date: number,
  at: Place,
): Wind => (year === undefined ? averageWind(seed, date, at) : recordedWind(year, date, at));

/** Miles north and east the sea itself carries a ship in a day. Nobody aboard can feel it. */
export const currentAt = ([lat, lon]: Place): readonly [number, number] => {
  const trades = smoothstep(9, 14, lat) * (1 - smoothstep(25, 30, lat)) * (1 - smoothstep(-24, -18, lon));
  const stream = smoothstep(31, 36, lat) * (1 - smoothstep(43, 47, lat)) * (1 - smoothstep(-50, -35, lon));
  const african = smoothstep(20, 24, lat) * (1 - smoothstep(38, 42, lat)) * smoothstep(-24, -16, lon);
  return [stream * 4 - african * 6, stream * 16 - trades * 9];
};

/** How well a ship sails at an angle to the wind: 0 is straight into it. */
export const drive = (course: number, wind: Wind): number => {
  const angle = angleBetween(course, wind.from);
  if (angle < 50) return 0.08;
  return 0.35 + 0.65 * smoothstep(50, 110, angle) - 0.12 * smoothstep(150, 180, angle);
};
