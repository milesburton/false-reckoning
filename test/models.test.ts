import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { SHIP_IDS } from '../src/content/ships.ts';
import { fromHalf, toHalf, unpackedModel } from '../src/model-format.ts';
import type { Rig } from '../src/view/boat.ts';
import { BONE_COUNT, bonesFor, handAt, postsOn, postureFor, type Task } from '../src/view/crew.ts';
import { DETAILS, type ModelName, rigged, spread } from '../src/view/models.ts';
import { STRIDE } from '../src/view/shape.ts';

const bytesOf = (name: ModelName) =>
  new Uint8Array(gunzipSync(readFileSync(`src/assets/models/${name}.bin`)));
const load = (name: ModelName) => spread(DETAILS[name], bytesOf(name));
const RIG: Rig = {
  ship: 'plain',
  canvas: 'plain',
  wind: 130,
  strength: 0.5,
  storm: false,
  anchored: false,
  people: 11,
  sails: 90,
  hull: 90,
  cargo: 0.5,
};

describe('the models', () => {
  it('pack small numbers closely', () => {
    for (const n of [0, 1, -1, 0.3333, -12.34, 0.00002]) expect(fromHalf(toHalf(n))).toBeCloseTo(n, 2);
  });
  it('arrive whole', () => {
    for (const name of Object.keys(DETAILS) as ModelName[]) {
      const { info, corners, near, far } = load(name);
      expect(corners.length).toBe(info.corners * STRIDE);
      expect(corners.some(Number.isNaN)).toBe(false);
      for (const list of [near, far])
        expect(list.reduce((a, b) => Math.max(a, b), 0)).toBeLessThan(info.corners);
      expect(far.length).toBeLessThan(near.length);
    }
    expect(() => unpackedModel(DETAILS.gull, bytesOf('gull').slice(1))).toThrow('damaged');
  });
  it('set, brace and furl their sails', () => {
    for (const ship of SHIP_IDS) {
      const model = load(ship);
      const count = (rig: Partial<Rig>) => rigged(model, { ...RIG, ship, ...rig }).triangles.length;
      const sailing = rigged(model, { ...RIG, ship });
      expect(sailing.corners.some(Number.isNaN)).toBe(false);
      expect(sailing.triangles.reduce((a, b) => Math.max(a, b), 0)).toBeLessThan(
        sailing.corners.length / STRIDE,
      );
      expect(count({ storm: true })).not.toBe(count({}));
      expect(count({ far: true })).toBeLessThan(count({}) / 2);
      // A yard swings the other way when the wind is on the other side.
      const other = rigged(model, { ...RIG, ship, wind: 230 });
      if (model.info.sails?.some((s) => s.square)) expect(other.corners).not.toEqual(sailing.corners);
    }
  });
});

describe('the crew', () => {
  /** Where a point of the standing man goes. */
  const moved = (bone: readonly number[], [x, y, z]: readonly [number, number, number]) =>
    [0, 1, 2].map(
      (r) =>
        (bone[r * 4] as number) * x +
        (bone[r * 4 + 1] as number) * y +
        (bone[r * 4 + 2] as number) * z +
        (bone[r * 4 + 3] as number),
    ) as [number, number, number];
  const TASKS: readonly Task[] = ['walk', 'scrub', 'haul', 'steer', 'watch', 'stand'];
  it('keep a foot or a knee on the deck whatever they do', () => {
    for (const task of TASKS)
      for (let beat = 0; beat < 12; beat += 0.13) {
        const bones = bonesFor(postureFor(task, beat));
        expect(bones).toHaveLength(BONE_COUNT);
        const heights = [
          [12, [0, 0, 0.08]],
          [15, [0, 0, -0.08]],
          [11, [0.06, 0.46, 0.08]],
          [14, [0.06, 0.46, -0.08]],
        ].map(
          ([bone, at]) =>
            moved(bones[bone as number] as readonly number[], at as [number, number, number])[1],
        );
        expect(Math.min(...heights), `${task} at ${beat.toFixed(1)}`).toBeGreaterThan(-0.12);
        expect(Math.min(...heights), `${task} at ${beat.toFixed(1)}`).toBeLessThan(0.12);
      }
  });
  it('get down low to scrub', () => {
    const head = (task: Task) => moved(bonesFor(postureFor(task, 1))[3] as readonly number[], [0, 1.6, 0])[1];
    expect(head('scrub')).toBeLessThan(1);
    expect(head('stand')).toBeGreaterThan(1.5);
  });
  it('stay on their own strip of deck, and steer and watch', () => {
    for (const ship of SHIP_IDS) {
      const walks = postsOn(DETAILS[ship].walks ?? []);
      expect(walks.length).toBeGreaterThanOrEqual(9);
      const seen = new Set<Task>();
      for (const [who, walk] of walks.entries())
        for (let time = 0; time < 60; time += 0.5) {
          const { spot, task } = handAt(walk, who, time, { storm: false, anchored: false });
          seen.add(task);
          const inside = (i: 0 | 1 | 2) =>
            spot[i] >= Math.min(walk[i] as number, walk[i + 3] as number) - 0.01 &&
            spot[i] <= Math.max(walk[i] as number, walk[i + 3] as number) + 0.01;
          expect([0, 1, 2].every((i) => inside(i as 0 | 1 | 2))).toBe(true);
        }
      for (const task of ['walk', 'scrub', 'haul', 'steer', 'watch'] as const) expect(seen).toContain(task);
    }
  });
  it('leave the scrubbing when it storms', () => {
    const walk = DETAILS.plain.walks?.[2] ?? [];
    for (let time = 0; time < 60; time++)
      expect(handAt(walk, 2, time, { storm: true, anchored: false }).task).not.toBe('scrub');
  });
});
