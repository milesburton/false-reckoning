/** Reads the zipped shapefiles that Natural Earth publishes. */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export type Point = readonly [number, number];

/** Reads a polygon shapefile: the rings of each shape. */
export const readShapes = (file: Buffer): readonly (readonly (readonly Point[])[])[] => {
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

/** The files in an archive, by their endings. */
export const unzipped = (bytes: Uint8Array, endings: readonly string[]): ((ending: string) => Buffer) => {
  const work = mkdtempSync(join(tmpdir(), 'false-reckoning-map-'));
  try {
    writeFileSync(join(work, 'map.zip'), bytes);
    execFileSync('unzip', ['-qo', join(work, 'map.zip'), '-d', work]);
    const names = readdirSync(work);
    const files = new Map(
      endings.map((ending) => {
        const name = names.find((n) => n.endsWith(`.${ending}`));
        if (!name) throw new Error(`The archive has no .${ending} file`);
        return [ending, readFileSync(join(work, name))];
      }),
    );
    return (ending) => files.get(ending) as Buffer;
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
};
