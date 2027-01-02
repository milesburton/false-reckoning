import type { Place } from '../content/places.ts';
import { clamp, hash, smoothstep } from './random.ts';
import { SALT } from './salts.ts';
import { angleBetween } from './sphere.ts';
import { monthOf, type Wind } from './winds.ts';

/** Share of summer days with fog where the cold Labrador Current meets warm air: see docs/.../reference/sea.md. */
const FOGGIEST = 0.45;
/** Beyond this, air is as good as clear. */
export const CLEAR_MILES = 40;

/** How likely fog is at a place and time of year. */
export const fogAt = ([lat, lon]: Place, month: number): number => {
  // July is the worst month, and January the best.
  const summer = 0.5 - 0.5 * Math.cos(((month - 0.5) / 12) * 2 * Math.PI);
  const cold = smoothstep(39, 43, lat) * (1 - smoothstep(56, 62, lat)) * (1 - smoothstep(-47, -40, lon));
  const elsewhere = 0.015 + 0.035 * smoothstep(33, 45, Math.abs(lat));
  return Math.max(elsewhere, cold * (0.08 + (FOGGIEST - 0.08) * summer));
};

/** Miles that can be seen today, in fog, rain, haze or clear air. */
export const milesSeen = (seed: number, date: number, at: Place, wind: Wind): number => {
  const roll = (n: number) => hash(seed, date, n, SALT.murk);
  // Warm wind from the south over cold water makes fog, and a strong wind blows it away.
  const warm = at[0] > 0 && angleBetween(wind.from, 190) < 75 ? 1.5 : 0.7;
  const still = 1 - smoothstep(9, 13, wind.metres);
  if (roll(0) < fogAt(at, monthOf(date)) * warm * still) return 0.12 + 1.6 * roll(1) ** 2;
  const rain = wind.kind === 'storm' ? Math.max(10, wind.rain ?? 10) : (wind.rain ?? 0);
  return clamp((14 + 26 * roll(2)) / (1 + rain / 5), 2, CLEAR_MILES);
};
/** Thick enough to be called fog. */
export const isFog = (miles: number): boolean => miles < 2;
