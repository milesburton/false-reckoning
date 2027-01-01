import { describe, expect, it } from 'vitest';
import type { Place } from '../src/content/places.ts';
import { answer, type CardId, deal } from '../src/sim/cards.ts';
import { known } from '../src/sim/known.ts';
import { landAhead } from '../src/sim/land.ts';
import { compareCounts, doubt, reckon } from '../src/sim/reckoning.ts';
import { deserialise, serialise } from '../src/sim/save.ts';
import { offset, shift } from '../src/sim/sphere.ts';
import type { Voyage } from '../src/sim/types.ts';
import { createVoyage, playDay } from '../src/sim/voyage.ts';

const sea = ((): Voyage => {
  let voyage = createVoyage(3, true);
  while (voyage.day < 22) voyage = playDay(voyage);
  const { card: _, sight: __, ...rest } = voyage;
  return { ...rest, auto: false, unrest: 'quiet', seen: [], money: 100 };
})();
const [who, other] = sea.crew.map((s) => s.id) as [number, number];
const choose = (voyage: Voyage, id: CardId, option: number): Voyage =>
  answer({ ...voyage, card: { id, who, other } }, option) as Voyage;
const dealt = (voyage: Voyage): readonly (CardId | undefined)[] =>
  Array.from({ length: 300 }, (_, seed) => deal({ ...voyage, seed, lastCard: -9 }).card?.id);

describe('comparing counts', () => {
  const voyages = Array.from({ length: 800 }, (_, seed) => {
    const truth: Place = [26, -55];
    const start = { miles: 0, days: 0, start: 4 };
    let guess = { at: shift(truth, 0, 2400), north: start, east: start };
    for (let day = 0; day < 20; day++) guess = reckon(guess, seed + 1, day, 270, 120);
    return { truth, before: guess, after: compareCounts(guess, truth, seed + 1, 21) };
  });
  const wrong = (key: 'before' | 'after') =>
    Math.sqrt(voyages.reduce((sum, v) => sum + offset(v.truth, v[key].at)[1] ** 2, 0) / voyages.length);
  it('brings the ship nearer her true place, and says so honestly', () => {
    expect(wrong('after')).toBeLessThan(wrong('before'));
    for (const { before, after } of voyages.slice(0, 20)) {
      expect(doubt(after).east).toBeCloseTo(doubt(before).east * 0.8, 6);
      expect(doubt(after).north).toBe(doubt(before).north);
    }
    const inside = voyages.filter(
      ({ truth, after }) => Math.abs(offset(truth, after.at)[1]) <= 2 * doubt(after).east,
    );
    expect(inside.length / voyages.length).toBeGreaterThan(0.9);
  });
  it('shows everyone a false count, and survives being saved', () => {
    const lied: Voyage = { ...sea, logged: 2000, told: 1400, tale: 'short' };
    const open = choose(lied, 'compare', 0);
    expect([open.told, open.tale]).toEqual([2000, 'true']);
    expect(choose(lied, 'compare', 1).told).toBe(1400);
    expect(deserialise(serialise(open))?.reckoning).toEqual(open.reckoning);
  });
  it('gives the screen nothing it could not know', () => {
    const view = known(choose({ ...sea, told: sea.logged }, 'compare', 0));
    expect(view).not.toHaveProperty('truth');
    expect(view.reckoning.at).not.toEqual(sea.truth);
  });
});

describe('cards from the journal', () => {
  it('show a carved stick only when new land really is near', () => {
    const near: Voyage = { ...sea, truth: [25, -73] };
    expect(landAhead(near.truth)).toBeDefined();
    expect(dealt(near)).toContain('stick');
    expect(landAhead([25, -45])).toBeUndefined();
    expect(dealt({ ...sea, truth: [25, -45] })).not.toContain('stick');
  });
  it('weep for the land only just after leaving it', () => {
    const days = (n: number): Voyage => ({
      ...sea,
      truth: [25, -45],
      reckoning: { ...sea.reckoning, east: { ...sea.reckoning.east, days: n } },
    });
    expect(dealt(days(2))).toContain('tears');
    expect(dealt(days(9))).not.toContain('tears');
  });
  it('break the rudder only before the last known harbour', () => {
    const early: Voyage = { ...sea, truth: [33, -10], called: ['palos'] };
    expect(dealt(early)).toContain('rudder');
    expect(dealt({ ...early, called: ['palos', 'gomera'] })).not.toContain('rudder');
  });
  it('argue over the reward in the first days ashore, and find worms later', () => {
    const ashore = (days: number): Voyage => ({
      ...sea,
      truth: [24.1, -74.5],
      ashore: 'new',
      day: 40,
      found: { at: [24, -74], day: 40 - days },
    });
    expect(dealt(ashore(1))).toContain('reward');
    expect(dealt(ashore(1))).not.toContain('worms');
    expect(dealt(ashore(9))).toContain('worms');
    expect(dealt(ashore(9))).not.toContain('reward');
  });
  it('cost a captain who claims the reward more than one who pays it', () => {
    const trust = (v: Voyage) => v.crew.reduce((sum, s) => sum + s.trust, 0);
    const [paid, claimed] = [choose(sea, 'reward', 0), choose(sea, 'reward', 2)];
    expect(paid.money).toBeLessThan(sea.money);
    expect(trust(claimed)).toBeLessThan(trust(sea));
    expect(trust(paid)).toBeGreaterThan(trust(sea));
  });
});
