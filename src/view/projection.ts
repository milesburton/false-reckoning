import type { Place } from '../content/places.ts';

/** Mercator: a steady compass course is a straight line. Units are degrees at the equator. */
export const northing = (lat: number): number =>
  (Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) * 180) / Math.PI;
const latitude = (north: number): number =>
  (Math.atan(Math.exp((north * Math.PI) / 180)) * 360) / Math.PI - 90;

export interface Frame {
  readonly width: number;
  readonly height: number;
  /** Pixels for each degree of longitude. */
  readonly scale: number;
  /** The longitude and northing at the middle of the picture. */
  readonly middle: readonly [number, number];
}

export const project = (
  { width, height, scale, middle }: Frame,
  [lat, lon]: Place,
): readonly [number, number] => [
  width / 2 + (lon - middle[0]) * scale,
  height / 2 - (northing(lat) - middle[1]) * scale,
];
export const placeAt = ({ width, height, scale, middle }: Frame, x: number, y: number): Place => [
  latitude(middle[1] - (y - height / 2) / scale),
  middle[0] + (x - width / 2) / scale,
];

/** Space covered by panels at each side. */
export interface Room {
  readonly width: number;
  readonly height: number;
  readonly left: number;
  readonly top: number;
  readonly bottom: number;
}

/** Shows the seas already known, and stretches only as far as the ship believes she has gone, so it gives nothing away. */
export const frameFor = ({ width, height, left, top, bottom }: Room, seen: readonly Place[]): Frame => {
  const [lats, lons] = [seen.map((p) => p[0]), seen.map((p) => p[1])];
  const west = Math.min(-34, ...lons.map((lon) => lon - 6));
  const east = Math.max(-2, ...lons.map((lon) => lon + 3));
  const south = Math.min(13, ...lats.map((lat) => lat - 4));
  const north = Math.max(44, ...lats.map((lat) => lat + 4));
  const [wide, high] = [Math.max(40, width - left), Math.max(40, height - top - bottom)];
  const scale = Math.min(wide / (east - west), high / (northing(north) - northing(south)));
  return {
    width,
    height,
    scale,
    middle: [
      (west + east) / 2 - left / 2 / scale,
      (northing(north) + northing(south)) / 2 - (bottom - top) / 2 / scale,
    ],
  };
};
