import type { Place } from '../content/places.ts';

const RADIANS = Math.PI / 180;
const EARTH = 3440.065;

export const turn = (degrees: number): number => ((degrees % 360) + 360) % 360;
/** Degrees between two directions, from 0 to 180. */
export const angleBetween = (a: number, b: number): number => Math.abs(turn(a - b + 180) - 180);

/** Nautical miles over the curve of the Earth. */
export const milesBetween = ([lat1, lon1]: Place, [lat2, lon2]: Place): number => {
  const half = (a: number, b: number) => Math.sin(((b - a) * RADIANS) / 2) ** 2;
  const h = half(lat1, lat2) + Math.cos(lat1 * RADIANS) * Math.cos(lat2 * RADIANS) * half(lon1, lon2);
  return 2 * EARTH * Math.asin(Math.sqrt(h));
};

/** Moves a place by miles north and east. A degree of longitude shrinks towards the poles. */
export const shift = ([lat, lon]: Place, north: number, east: number): Place => {
  const to = lat + north / 60;
  return [to, lon + east / (60 * Math.cos(((lat + to) / 2) * RADIANS))];
};

/** Miles north and east from one place to another. */
export const offset = ([lat1, lon1]: Place, [lat2, lon2]: Place): readonly [number, number] => [
  (lat2 - lat1) * 60,
  (lon2 - lon1) * 60 * Math.cos(((lat1 + lat2) / 2) * RADIANS),
];

/** Miles north and east made by sailing one compass direction. */
export const along = (bearing: number, miles: number): readonly [number, number] => [
  Math.cos(bearing * RADIANS) * miles,
  Math.sin(bearing * RADIANS) * miles,
];

/** The steady compass course from one place to another. */
export const courseTo = (from: Place, to: Place): number => {
  const [north, east] = offset(from, to);
  return turn(Math.atan2(east, north) / RADIANS);
};

const POINTS = [
  'N',
  'NNE',
  'NE',
  'ENE',
  'E',
  'ESE',
  'SE',
  'SSE',
  'S',
  'SSW',
  'SW',
  'WSW',
  'W',
  'WNW',
  'NW',
  'NNW',
];
export const pointOf = (degrees: number): string => POINTS[Math.round(turn(degrees) / 22.5) % 16] as string;
