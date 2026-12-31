import { describe, expect, it } from 'vitest';
import type { Place } from '../src/content/places.ts';
import { courseTo, milesBetween, shift } from '../src/sim/sphere.ts';
import { lookButtons } from '../src/ui/panels.ts';
import {
  between,
  type Camera,
  cameraFor,
  dragged,
  frameOf,
  outlinesOf,
  placeAt,
  project,
  spotFor,
  vectorOf,
  zoomed,
} from '../src/view/globe.ts';

const ROOM = { width: 1200, height: 800, left: 380, top: 50, bottom: 0 };
const frame = (at: Place, size = 1) => frameOf(ROOM, { at, size });
const ring = (...places: readonly Place[]) => places.map(vectorOf);

describe('the globe', () => {
  it('turns places into pixels and back', () => {
    for (const at of [
      [28, -40],
      [-60, 170],
      [80, 10],
    ] as const) {
      const now = frame(at, 1.4);
      for (const place of [at, shift(at, 500, 900), shift(at, -800, -400)]) {
        const [x, y] = project(now, place) as readonly [number, number];
        expect(milesBetween(placeAt(now, x, y) as Place, place)).toBeLessThan(0.1);
      }
    }
  });
  it('sits in the space the panels leave, with north up and west to the left', () => {
    const now = frame([20, -40]);
    const [x, y] = project(now, [20, -40]) as readonly [number, number];
    expect(x).toBeCloseTo(790);
    expect(y).toBeCloseTo(425);
    expect((project(now, [30, -40]) as [number, number])[1]).toBeLessThan(425);
    expect((project(now, [20, -50]) as [number, number])[0]).toBeLessThan(790);
  });
  it('hides what is round the back, and knows when a click misses', () => {
    expect(project(frame([20, -40]), [-20, 140])).toBeUndefined();
    expect(placeAt(frame([20, -40]), 385, 60)).toBeUndefined();
  });
});

describe('land at the rim', () => {
  // Clockwise seen from outside: north-west, north-east, south-east, south-west.
  const box = (west: number, east: number) =>
    ring([20, west], [20, (west + east) / 2], [20, east], [-20, east], [-20, (west + east) / 2], [-20, west]);
  const now = frame([0, 0]);
  it('is whole when it is all in front, and gone when it is all behind', () => {
    expect(outlinesOf(now, [box(-20, 20)]).shapes).toHaveLength(1);
    expect(outlinesOf(now, [box(-20, 20)]).shapes[0]?.[0]?.rim).toBeUndefined();
    expect(outlinesOf(now, [box(160, 200)])).toEqual({ coasts: [], shapes: [] });
  });
  it('is closed the short way when it goes over the edge', () => {
    for (const [west, east] of [
      [60, 130],
      [-130, -60],
    ] as const) {
      const { shapes, coasts } = outlinesOf(now, [box(west, east)]);
      expect(coasts).toHaveLength(1);
      expect(shapes).toHaveLength(1);
      const [from, to] = shapes[0]?.[0]?.rim ?? [0, 0];
      const swept = (((to - from) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
      expect(swept).toBeCloseTo((40 * Math.PI) / 180, 1);
    }
  });
  it('joins one coast to the next when land crosses the edge twice', () => {
    // A belt of land across the whole near side.
    const belt = [box(-100, 100)];
    const { shapes, coasts } = outlinesOf(now, belt);
    expect(coasts).toHaveLength(2);
    expect(shapes).toHaveLength(1);
    expect(shapes[0]).toHaveLength(2);
  });
});

describe('looking around', () => {
  const start: Camera = { at: [20, -40], size: 1 };
  it('follows the finger', () => {
    const now = frame([20, -40]);
    const next = frameOf(ROOM, dragged(start, now, 50, 30));
    const [x, y] = project(next, [20, -40]) as readonly [number, number];
    expect(x).toBeCloseTo(840, -1);
    expect(y).toBeCloseTo(455, -1);
  });
  it('never turns over the poles or zooms without end', () => {
    expect(dragged(start, frame([20, -40]), 0, 9999).at[0]).toBe(85);
    expect(zoomed(start, 1e6).size).toBe(16);
    expect(zoomed(start, 1e-6).size).toBe(0.7);
  });
  it('moves the short way across the date line, and arrives', () => {
    const to: Camera = { at: [0, -170], size: 2 };
    let now: Camera = { at: [0, 170], size: 1 };
    now = between(now, to, 0.5);
    expect(Math.abs(now.at[1])).toBeCloseTo(180, 5);
    for (let i = 0; i < 40; i++) now = between(now, to, 0.5);
    expect(now).toBe(to);
  });
  it('keeps every place it is asked to show on screen', () => {
    const places: readonly Place[] = [
      [44, -4],
      [13, -34],
      [18, -75],
    ];
    const now = frameOf(ROOM, cameraFor(places));
    for (const place of places) {
      const [x, y] = project(now, place) as readonly [number, number];
      expect(x).toBeGreaterThan(ROOM.left);
      expect(x).toBeLessThan(ROOM.width);
      expect(y).toBeGreaterThan(ROOM.top);
      expect(y).toBeLessThan(ROOM.height);
    }
    expect(courseTo([44, -4], [13, -34])).toBeGreaterThan(180);
  });
  it('offers the way back to the ship only once moved', () => {
    expect(lookButtons(false)).not.toContain('Follow the ship');
    expect(lookButtons(true)).toContain('Follow the ship');
  });
});

describe('names on the globe', () => {
  it('move aside for each other, and give way when there is no room', () => {
    expect(spotFor([100, 100], 50, [])?.at).toEqual([107, 104]);
    expect(spotFor([100, 100], 50, [[110, 95, 160, 105]])?.at).toEqual([43, 104]);
    expect(spotFor([100, 100], 50, [[0, 0, 300, 300]])).toBeUndefined();
  });
});
