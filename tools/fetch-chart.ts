/** Downloads Natural Earth's land outlines, keeps the part of the world we sail in, and writes it for the chart. */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PLACES } from '../src/content/places.ts';

const ARCHIVE = 'https://naciscdn.org/naturalearth/50m/physical/ne_50m_land.zip';
const SHA256 = '0b8e670cf80dce9cbebe2a193bc44ba5602758c22e1fa603980553646d7ff162';
/** West, south, east, north: the Atlantic. */
const KEEP = [-101, -41, 21, 67] as const;
/** Outlines smaller than this many square degrees are dropped, unless a port is near. */
const SMALLEST = 0.004;
const STEP = 0.09;

type Point = readonly [number, number];

/** Reads a polygon shapefile: the rings of each shape. */
const readShapes = (file: Buffer): readonly (readonly (readonly Point[])[])[] => {
  const shapes: Point[][][] = [];
  for (let at = 100; at < file.length; ) {
    const length = file.readInt32BE(at + 4) * 2;
    const start = at + 8;
    const rings: Point[][] = [];
    if (file.readInt32LE(start) === 5) {
      const parts = file.readInt32LE(start + 36);
      const points = file.readInt32LE(start + 40);
      const first = Array.from({ length: parts }, (_, i) => file.readInt32LE(start + 44 + i * 4));
      const base = start + 44 + parts * 4;
      first.forEach((from, i) => {
        const to = first[i + 1] ?? points;
        rings.push(
          Array.from({ length: to - from }, (_, j) => [
            file.readDoubleLE(base + (from + j) * 16),
            file.readDoubleLE(base + (from + j) * 16 + 8),
          ]),
        );
      });
    }
    shapes.push(rings);
    at = start + length;
  }
  return shapes;
};

const area = (ring: readonly Point[]): number =>
  Math.abs(
    ring.reduce((sum, [x, y], i) => {
      const [nx, ny] = ring[(i + 1) % ring.length] as Point;
      return sum + (x * ny - nx * y) / 2;
    }, 0),
  );
const nearPort = (ring: readonly Point[]): boolean =>
  ring.some(([x, y]) => Object.values(PLACES).some(({ at }) => Math.hypot(at[1] - x, at[0] - y) < 1.5));
const inside = ([x, y]: Point): boolean => x > KEEP[0] && x < KEEP[2] && y > KEEP[1] && y < KEEP[3];
const thin = (ring: readonly Point[], step: number): readonly Point[] => {
  let last: Point | undefined;
  return ring.filter((point) => {
    if (last && Math.hypot(point[0] - last[0], point[1] - last[1]) < step) return false;
    last = point;
    return true;
  });
};

const COUNTRIES = 'https://naciscdn.org/naturalearth/50m/cultural/ne_50m_admin_0_countries.zip';
const COUNTRIES_SHA256 = '5fed433373581fa648920435f937d95f2d3c0200e067409c6478dcdf1b853139';

/** Reads one column of a shapefile's table. */
const readColumn = (table: Buffer, wanted: string): readonly string[] => {
  const [rows, start, wide] = [table.readUInt32LE(4), table.readUInt16LE(8), table.readUInt16LE(10)];
  let from = 1;
  for (let at = 32; table[at] !== 0x0d; at += 32) {
    const name = table.toString('latin1', at, at + 11).replace(/\0.*$/, '');
    const length = table[at + 16] as number;
    if (name === wanted)
      return Array.from({ length: rows }, (_, row) => {
        const cell = start + row * wide + from;
        return table
          .toString('utf8', cell, cell + length)
          .replace(/\0/g, '')
          .trim();
      });
    from += length;
  }
  throw new Error(`The table has no column ${wanted}`);
};

const unpacked = async (url: string, sum: string, name: string): Promise<(ending: string) => Buffer> => {
  const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
  const found = createHash('sha256').update(bytes).digest('hex');
  if (found !== sum) throw new Error(`The map data has changed: expected ${sum}, got ${found}`);
  const work = mkdtempSync(join(tmpdir(), 'false-reckoning-chart-'));
  try {
    writeFileSync(join(work, 'map.zip'), bytes);
    execFileSync('unzip', ['-qo', join(work, 'map.zip'), '-d', work]);
    const files = new Map(
      ['shp', 'dbf'].map((ending) => [ending, readFileSync(join(work, `${name}.${ending}`))]),
    );
    return (ending) => files.get(ending) as Buffer;
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
};
/** Longitude and latitude in hundredths of a degree, one after the other. */
const flat = (ring: readonly Point[]): readonly number[] =>
  ring.flatMap(([x, y]) => [Math.round(x * 100), Math.round(y * 100)]);

const all = readShapes((await unpacked(ARCHIVE, SHA256, 'ne_50m_land'))('shp')).flat();
const sailed = (ring: readonly Point[]) => ring.some(inside);
const write = (file: string, rings: readonly (readonly Point[])[]): void => {
  const kept = rings.filter((ring) => ring.length > 2).map(flat);
  writeFileSync(file, `${JSON.stringify(kept)}\n`);
  console.log(`${file}: ${kept.length} outlines, ${kept.reduce((n, r) => n + r.length / 2, 0)} points`);
};
write(
  'src/content/land.json',
  all
    .filter((ring) => sailed(ring) && (area(ring) > SMALLEST || nearPort(ring)))
    .map((ring) => thin(ring, area(ring) > SMALLEST ? STEP : 0.01)),
);
// The rest of the world is only for looking at, so it can be rough.
write(
  'src/content/far-land.json',
  all.filter((ring) => !sailed(ring) && area(ring) > 0.4).map((ring) => thin(ring, 0.35)),
);

// Borders of today, to say at the end where a captain really came ashore.
const today = await unpacked(COUNTRIES, COUNTRIES_SHA256, 'ne_50m_admin_0_countries');
const names = readColumn(today('dbf'), 'NAME_LONG');
const countries = readShapes(today('shp')).flatMap((rings, i) => {
  const points = rings.flatMap((ring) =>
    thin(
      ring.filter((p) => inside(p) && p[0] < -34),
      0.12,
    ),
  );
  return points.length > 0 ? [[names[i], flat(points)] as const] : [];
});
writeFileSync('src/content/countries.json', `${JSON.stringify(Object.fromEntries(countries))}\n`);
console.log(countries.map(([name, points]) => `${name} ${points.length / 2}`).join(', '));
