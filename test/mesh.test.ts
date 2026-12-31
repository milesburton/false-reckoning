import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import type { Place } from '../src/content/places.ts';
import { HEIGHTS_WIDE, unpackHeights } from '../src/view/earth.ts';
import { frameOf, placeAt } from '../src/view/globe.ts';
import { grid, type Patch, patchesFor, SQUARES } from '../src/view/mesh.ts';
import { EASIEST, FULL, type Pace, paced } from '../src/view/pace.ts';

const room = { width: 1280, height: 800, left: 380, top: 50, bottom: 0 };
const holds = ([lat, lon]: Place, [west, south, size]: Patch) =>
  lon >= west && lon < west + size && lat >= south && lat < south + size;

describe('the mesh of the Earth', () => {
  it('covers every place on screen exactly once, at any size', () => {
    for (const size of [0.7, 1, 4, 16])
      for (const at of [
        [30, -40],
        [80, 100],
        [-20, 179],
      ] as const) {
        const frame = frameOf(room, { at, size });
        const patches = patchesFor(frame, 3);
        for (let x = 390; x < 1280; x += 60)
          for (let y = 60; y < 800; y += 60) {
            const place = placeAt(frame, x, y);
            if (place) expect(patches.filter((patch) => holds(place, patch))).toHaveLength(1);
          }
      }
  });
  it('is finer close up, and never draws much more than it must', () => {
    const finest = (size: number) =>
      Math.min(...patchesFor(frameOf(room, { at: [20, -70], size }), 3).map(([, , wide]) => wide));
    expect(finest(4)).toBeLessThan(finest(0.7));
    for (const size of [0.7, 1, 2, 4, 8, 16]) {
      const count = patchesFor(frameOf(room, { at: [20, -70], size }), 3).length;
      expect(count * SQUARES ** 2 * 2).toBeLessThan(3_000_000);
    }
  });
  it('has a hem, and no triangle uses a corner that is not there', () => {
    const { corners, triangles } = grid();
    expect(Math.max(...triangles)).toBe(corners.length / 3 - 1);
    expect(corners.filter((n, i) => i % 3 === 2 && n === 1)).toHaveLength(4 * (SQUARES + 2));
  });
});

describe('the pace', () => {
  const following = (seconds: number, pictures: number): Pace =>
    Array.from({ length: pictures }).reduce<Pace>((pace) => paced(pace, seconds), FULL);
  it('keeps full detail on a quick machine, and eases off on a slow one', () => {
    expect(following(1 / 30, 200).ease).toBe(1);
    expect(paced(FULL, 3).ease).toBe(1);
    expect(following(0.2, 2).ease).toBeGreaterThan(1);
    expect(following(0.9, 50).ease).toBe(EASIEST);
  });
});

describe('the heights', () => {
  const heights = unpackHeights(gunzipSync(readFileSync('src/assets/heights.bin')));
  const at = (lat: number, lon: number) =>
    heights[
      Math.floor(((90 - lat) / 180) * (HEIGHTS_WIDE / 2)) * HEIGHTS_WIDE +
        Math.floor(((lon + 180) / 360) * HEIGHTS_WIDE)
    ] as number;
  it('are right for places everyone can look up, in kilometres', () => {
    expect(heights).toHaveLength((HEIGHTS_WIDE * HEIGHTS_WIDE) / 2);
    expect(at(19.4, -99.1)).toBeCloseTo(2.24, 1); // Mexico City
    expect(at(33, 88)).toBeGreaterThan(4.5); // Tibet
    expect(at(19.7, -66.5)).toBeLessThan(-7.5); // the Puerto Rico Trench
  });
});
