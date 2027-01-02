import { describe, expect, it } from 'vitest';
import type { Place } from '../src/content/places.ts';
import { companyOf, iceAt, KINDS, weedAt } from '../src/sim/company.ts';
import { landAround } from '../src/sim/land.ts';
import { CLEAR_MILES, fogAt, isFog, milesSeen } from '../src/sim/murk.ts';
import type { Wind } from '../src/sim/winds.ts';
import { type Around, gathered, met } from '../src/view/company.ts';

const BANKS: Place = [46, -50];
const SARGASSO: Place = [27, -55];
const TENERIFE: Place = [28.27, -16.64];
const days = Array.from({ length: 400 }, (_, i) => i);
const seenAt = (truth: Place, leaves = 120) =>
  days.map((seed) => companyOf({ seed, day: 10, leaves, truth, course: 270 }));
const share = (truth: Place, kind: string, leaves?: number) =>
  seenAt(truth, leaves).filter((all) => all.some((s) => s.kind === kind)).length / days.length;

describe('what there is to see on the water', () => {
  it('has ice off Newfoundland in spring, and none in the tropics', () => {
    expect(iceAt(BANKS, 3)).toBeGreaterThan(0.4);
    expect(iceAt(BANKS, 9)).toBeLessThan(iceAt(BANKS, 3) / 2);
    // A stray or two on the way home.
    expect(iceAt([38, -45], 7)).toBeGreaterThan(0.15);
    expect(iceAt([20, -50], 3)).toBe(0);
    expect(share(SARGASSO, 'ice')).toBe(0);
  });
  it('has weed only in the Sargasso Sea', () => {
    expect(weedAt(SARGASSO)).toBe(1);
    expect(weedAt([28, -20])).toBe(0);
    expect(share(SARGASSO, 'weed')).toBeGreaterThan(0.8);
    expect(share(BANKS, 'weed')).toBe(0);
  });
  it('never has a ship from Europe on the far side', () => {
    expect(share([28.5, -16], 'ship')).toBeGreaterThan(0.3);
    for (const far of [SARGASSO, BANKS, [20, -70] as const]) expect(share(far, 'ship')).toBe(0);
  });
  it('is the same each time, and stays for more than a day', () => {
    expect(seenAt(BANKS)).toEqual(seenAt(BANKS));
    const on = (day: number) => companyOf({ seed: 5, day, leaves: 120, truth: BANKS, course: 270 });
    const kept = days
      .slice(0, 60)
      .filter((day) => on(day).some((a) => on(day + 1).some((b) => a.kind === b.kind && a.seed === b.seed)));
    expect(kept.length).toBeGreaterThan(15);
  });
});

describe('thick weather', () => {
  const fair: Wind = { from: 190, strength: 0.3, kind: 'fair', metres: 6 };
  it('is worst on the Grand Banks in July', () => {
    expect(fogAt(BANKS, 6)).toBeGreaterThan(0.35);
    expect(fogAt(BANKS, 0)).toBeLessThan(0.15);
    expect(fogAt([25, -40], 6)).toBeLessThan(0.05);
  });
  it('lets the lookout see between a cable and the horizon', () => {
    for (const seed of days) {
      const miles = milesSeen(seed, 190, BANKS, fair);
      expect(miles).toBeGreaterThan(0.1);
      expect(miles).toBeLessThanOrEqual(CLEAR_MILES);
    }
    expect(days.filter((seed) => isFog(milesSeen(seed, 190, BANKS, fair))).length).toBeGreaterThan(100);
    expect(days.filter((seed) => isFog(milesSeen(seed, 190, BANKS, { ...fair, metres: 20 })))).toEqual([]);
  });
  it('hides land that is not close, and clear air shows a mountain from far off', () => {
    const off = (miles: number): Place => [TENERIFE[0] - miles / 60, TENERIFE[1]];
    expect(landAround(off(38)).length).toBeGreaterThan(0);
    expect(landAround(off(38), 15)).toEqual([]);
    expect(landAround(off(60))).toEqual([]);
    expect(landAround(off(28), 1)).toEqual([]);
    // Near enough to hear the surf.
    expect(landAround(off(16), 1).length).toBeGreaterThan(0);
  });
});

describe('the company as it is drawn', () => {
  const around = (time: number): Around => ({
    time,
    course: 270,
    wind: { from: 50, strength: 0.5, storm: false },
    anchored: false,
    dry: () => false,
  });
  const everything = KINDS.map((kind, i) => ({
    kind,
    seed: 100 + i,
    bearing: 200 + i * 20,
    miles: 0.2,
    heading: 250,
    many: kind === 'weed' ? 0.7 : 3,
  }));
  it('comes in slowly, moves, and goes again', () => {
    let meeting = met(new Map(), everything, 0, [0, 0], false);
    expect(gathered(meeting, around(0)).weed).toBeLessThan(0.05);
    for (let t = 0; t < 60; t++) meeting = met(meeting, everything, 1, [-3, 0], false);
    const now = gathered(meeting, around(60));
    expect(now.weed).toBeCloseTo(0.7);
    expect(new Set(now.things.map((t) => t.model.kind))).toContain('ice');
    for (const thing of now.things)
      for (const n of [thing.east, thing.south, thing.lift, thing.course, thing.size])
        expect(n).not.toBeNaN();
    for (let t = 0; t < 60; t++) meeting = met(meeting, [], 1, [-3, 0], false);
    expect(meeting.size).toBe(0);
  });
  it('is all there at once when nothing may move', () => {
    const meeting = met(new Map(), everything, 0, [0, 0], true);
    expect(gathered(meeting, around(0)).weed).toBeCloseTo(0.7);
    expect(met(meeting, [], 0, [0, 0], true).size).toBe(0);
  });
  it('keeps other ships out of the eye of the wind, and everything off dry land', () => {
    const meeting = met(new Map(), everything, 0, [0, 0], true);
    const ships = gathered(meeting, around(0)).things.filter((t) => t.model.kind === 'ship');
    expect(ships.length).toBeGreaterThan(0);
    for (const { course } of ships) expect((((course - 50) % 360) + 360) % 360).toBeGreaterThanOrEqual(75);
    const ashore = gathered(meeting, { ...around(0), dry: () => true }).things.map((t) => t.model.kind);
    expect(ashore.filter((k) => k === 'ice' || k === 'ship')).toEqual([]);
  });
});
