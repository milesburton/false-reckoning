import type { Place } from '../content/places.ts';
import { clamp, hash, noise, smoothstep } from './random.ts';
import { SALT } from './salts.ts';
import { angleBetween, turn } from './sphere.ts';

export interface Wind {
  /** The direction it blows from. */
  readonly from: number;
  /** 0 is a flat calm, 1 is a gale. */
  readonly strength: number;
  readonly kind: 'calm' | 'fair' | 'storm';
}

const START = Date.UTC(1491, 7, 1);
export const dateOf = (day: number): Date => new Date(START + day * 86_400_000);
/** 0 is January, with fractions for the days. */
const monthOf = (day: number): number => {
  const date = dateOf(day);
  return date.getUTCMonth() + (date.getUTCDate() - 1) / 31;
};

/** East and north parts of a wind of some strength from a direction. */
const blowing = (from: number, strength: number): readonly [number, number] => {
  const way = ((from + 180) * Math.PI) / 180;
  return [Math.sin(way) * strength, Math.cos(way) * strength];
};

/** The great wind belts of the Atlantic, much simplified. They move north in summer. Real records replace them in stage 3. */
export const beltAt = ([lat, lon]: Place, month: number): readonly [number, number] => {
  // 1 at the start of September, -1 at the start of March.
  const season = Math.cos(((month - 8) / 12) * 2 * Math.PI);
  const calms = 6 + 3 * season;
  const [top, west] = [29 + 2 * season, 35 + 2 * season];
  const trade = smoothstep(calms, calms + 6, lat) * (1 - smoothstep(top - 3, top + 3, lat));
  const westerly = smoothstep(west - 3, west + 4, lat);
  const southern = 1 - smoothstep(calms - 8, calms - 1, lat);
  const iberian = smoothstep(-24, -14, lon) * smoothstep(27, 31, lat) * (1 - smoothstep(41, 45, lat));
  const winter = 0.12 * (1 - season);
  const parts = [
    [blowing(60, 0.68), trade],
    [blowing(255, 0.6 + winter), westerly * (1 - 0.75 * iberian)],
    [blowing(130, 0.62), southern],
    [blowing(15, 0.5), iberian * (0.75 + 0.25 * season)],
  ] as const;
  return [
    parts.reduce((sum, [wind, share]) => sum + wind[0] * share, 0),
    parts.reduce((sum, [wind, share]) => sum + wind[1] * share, 0),
  ];
};

/** Today's wind at a place. Weather lasts a few days before it changes. */
export const windAt = (seed: number, day: number, at: Place): Wind => {
  const belt = beltAt(at, monthOf(day));
  const gust = (salt: number, row: number) => noise(seed + salt * 7919, day / 3, row + 0.5) - 0.5;
  const east = belt[0] + gust(SALT.windTurn, 0) * 0.75;
  const north = belt[1] + gust(SALT.windTurn, 3) * 0.75;
  const strength = clamp(Math.hypot(east, north) + gust(SALT.windSpeed, 0) * 0.3, 0.04, 0.95);
  const rough = Math.abs(at[0]) > 33 ? 0.075 : 0.025;
  const storm = strength > 0.45 && hash(seed, day, SALT.storm) < rough;
  return {
    from: turn((Math.atan2(east, north) * 180) / Math.PI + 180),
    strength: storm ? 1 : strength,
    kind: storm ? 'storm' : strength < 0.14 ? 'calm' : 'fair',
  };
};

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
