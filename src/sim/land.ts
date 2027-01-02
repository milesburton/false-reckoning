import rings from '../content/land.json' with { type: 'json' };
import type { Place } from '../content/places.ts';
import { PORTS, type PortId } from '../content/ports.ts';
import { along, angleBetween, courseTo, milesBetween, shift } from './sphere.ts';

/** Land outlines: longitude and latitude in hundredths of a degree, one after the other. */
export const LAND: readonly (readonly number[])[] = [
  ...rings,
  // Islands too small for the map we use, and known to Portugal since 1418 and 1438: Porto Santo and the Savage Islands.
  [-1641, 3303, -1635, 3302, -1628, 3306, -1630, 3311, -1637, 3310],
  [-1588, 3013, -1585, 3013, -1585, 3016, -1588, 3016],
];

/** The Atlantic, cut into squares a tenth of a degree across, because asking each outline is slow. */
export const EDGE = { west: -100, east: 20, south: -40, north: 66 } as const;
const CELLS = 10;
const WIDE = (EDGE.east - EDGE.west) * CELLS;
const HIGH = (EDGE.north - EDGE.south) * CELLS;

const drawn = (): Uint8Array => {
  const grid = new Uint8Array(WIDE * HIGH);
  const column = (x: number) => Math.floor((x / 100 - EDGE.west) * CELLS);
  for (const ring of LAND) {
    const crossings: number[][] = Array.from({ length: HIGH }, () => []);
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      const [x1, y1, x2, y2] = [ring[j], ring[j + 1], ring[i], ring[i + 1]] as [
        number,
        number,
        number,
        number,
      ];
      const row = Math.floor((y2 / 100 - EDGE.south) * CELLS);
      // Corners are marked so that islands smaller than a square are not lost.
      if (row >= 0 && row < HIGH && column(x2) >= 0 && column(x2) < WIDE) grid[row * WIDE + column(x2)] = 1;
      const [low, high] = [Math.min(y1, y2), Math.max(y1, y2)];
      const first = Math.max(0, Math.floor((low / 100 - EDGE.south) * CELLS) - 1);
      const last = Math.min(HIGH - 1, Math.ceil((high / 100 - EDGE.south) * CELLS) + 1);
      for (let r = first; r <= last; r++) {
        // One test for both ends, so that a shared corner is counted exactly once.
        const y = ((r + 0.5) / CELLS + EDGE.south) * 100;
        if (y >= low && y < high) crossings[r]?.push(x1 + ((y - y1) * (x2 - x1)) / (y2 - y1));
      }
    }
    crossings.forEach((xs, r) => {
      const sorted = xs.sort((a, b) => a - b);
      for (let i = 0; i + 1 < sorted.length; i += 2) {
        const from = Math.max(0, column(sorted[i] as number));
        const to = Math.min(WIDE - 1, column(sorted[i + 1] as number));
        for (let c = from; c <= to; c++) grid[r * WIDE + c] = 1;
      }
    });
  }
  return grid;
};

let grid: Uint8Array | undefined;
export const isLand = ([lat, lon]: Place): boolean => {
  grid ??= drawn();
  const [row, col] = [Math.floor((lat - EDGE.south) * CELLS), Math.floor((lon - EDGE.west) * CELLS)];
  return row >= 0 && row < HIGH && col >= 0 && col < WIDE && grid[row * WIDE + col] === 1;
};

export const onChart = ([lat, lon]: Place): boolean =>
  lat > EDGE.south + 1 && lat < EDGE.north - 1 && lon > EDGE.west + 1 && lon < EDGE.east - 1;

/** Miles from which land can be seen. */
export const IN_SIGHT = 22;
const LOOKS = Array.from({ length: 16 }, (_, i) => i * 22.5);

/** The high islands Europe knew, which stand above the horizon long before any beach does. Metres are in the docs. */
const PEAKS: readonly Place[] = [
  [28.27, -16.64],
  [28.75, -17.88],
  [27.96, -15.57],
  [32.76, -16.94],
  [38.47, -28.4],
  [14.95, -24.34],
  [17.06, -25.16],
];
/** Miles from which a mountain can be seen, if the air is clear enough. */
const PEAK_IN_SIGHT = 42;
/** Fog hides land until a ship is nearly on it, but the lookout still hears the surf. */
const HEARD = 7;

/** Directions in which land can be seen, when the air lets anybody see so many miles. */
export const landAround = (at: Place, clear = Number.POSITIVE_INFINITY): readonly number[] => {
  const peaks = PEAKS.filter((peak) => milesBetween(at, peak) < Math.min(PEAK_IN_SIGHT, clear)).map((peak) =>
    courseTo(at, peak),
  );
  return LOOKS.filter(
    (look) =>
      peaks.some((bearing) => angleBetween(bearing, look) <= 11.25) ||
      [HEARD, 14, IN_SIGHT].some((miles) => {
        if (miles > Math.max(HEARD, clear)) return false;
        const [north, east] = along(look, miles);
        return isLand(shift(at, north, east));
      }),
  );
};

const FLIGHT = [60, 110, 160, 210];
/** The way to the nearest unknown land that birds might have come from. */
export const landAhead = (at: Place): number | undefined => {
  for (const miles of FLIGHT)
    for (const bearing of LOOKS) {
      const [north, east] = along(bearing, miles);
      const there = shift(at, north, east);
      if (isLand(there) && isNew(there)) return bearing;
    }
  return undefined;
};

/** Middles of the squares of land near a place, for drawing a coast as it is found. */
export const landNear = ([lat, lon]: Place, squares = 4): readonly Place[] => {
  const [row, col] = [Math.floor(lat * CELLS), Math.floor(lon * CELLS)];
  const reach = Array.from({ length: squares * 2 + 1 }, (_, i) => i - squares);
  return reach.flatMap((r) =>
    reach
      .map((c): Place => [(row + r + 0.5) / CELLS, (col + c + 0.5) / CELLS])
      .filter((place) => isLand(place)),
  );
};

/** West of this is unknown to anybody in Europe in the game. */
export const isNew = ([lat, lon]: Place): boolean => lon < -34 || (lat > 59 && lon < -25);
/** Whether any land in sight is the coast she set out from. */
export const isHome = ([lat, lon]: Place, port: PortId): boolean => {
  const [south, north, west, east] = PORTS[port].coast;
  return lat > south && lat < north && lon > west && lon < east;
};
