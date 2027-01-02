import { describe, expect, it } from 'vitest';
import type { Place } from '../src/content/places.ts';
import { SHIP_IDS, SHIPS } from '../src/content/ships.ts';
import { type Atlas, chartsFrom, EMPTY, remember, windsNear } from '../src/sim/atlas.ts';
import { attempt } from '../src/sim/commands.ts';
import { known } from '../src/sim/known.ts';
import { isLand } from '../src/sim/land.ts';
import { deserialiseAtlas, serialiseAtlas } from '../src/sim/save.ts';
import { milesBetween } from '../src/sim/sphere.ts';
import type { Voyage } from '../src/sim/types.ts';
import { createVoyage, playDay } from '../src/sim/voyage.ts';
import { createSaves } from '../src/storage.ts';
import { ending, pastText, rumourText } from '../src/ui/panels.ts';

const sail = (seed: number, atlas: Atlas = EMPTY): Voyage => {
  let voyage = createVoyage(seed, true, chartsFrom(atlas));
  while (!voyage.ended) voyage = playDay(voyage);
  return voyage;
};
const seeds = Array.from({ length: 60 }, (_, i) => i + 1);
const all = seeds.map((seed) => sail(seed));
const first = (how: string) => all.find((v) => v.ended?.how === how) as Voyage;
const home = first('home');
/** Lost, with no barrel thrown overboard first. */
const lost = all.find((v) => v.ended?.how === 'overthrown' && !(v.found && v.barrel)) as Voyage;
const chart = (voyage: Voyage, at: Place, doubt: number): Voyage => ({
  ...voyage,
  coast: [at],
  surveyed: [[25, -76]],
  coastDoubt: doubt,
});

describe('a chart that came home', () => {
  const atlas = remember(EMPTY, home);
  it('is drawn where the pilot thought the land was, not where it is', () => {
    expect(chartsFrom(atlas).land).toEqual(home.coast);
    const errors = all
      .filter((v) => v.ended?.how === 'home')
      .flatMap((v) => v.coast.map((at, i) => milesBetween(at, v.surveyed[i] as Place)));
    expect(Math.max(...errors)).toBeGreaterThan(20);
    for (const square of home.surveyed) expect(isLand(square)).toBe(true);
  });
  it('never tells the next captain where land really is', () => {
    const next = createVoyage(2, false, chartsFrom(atlas));
    expect(next.charts).not.toHaveProperty('coast');
    expect(JSON.stringify(known(next))).not.toContain('square');
    expect(known(home)).not.toHaveProperty('surveyed');
  });
  it('keeps the winds that were met', () => {
    expect(atlas.winds.reduce((sum, w) => sum + w.days, 0)).toBe(home.winds.length);
    const { month } = home.winds[0] as Voyage['winds'][number];
    expect(windsNear(atlas.winds, month).length).toBeGreaterThan(0);
    expect(windsNear(atlas.winds, (month + 1.5) % 12).length).toBeGreaterThan(0);
  });
  it('is put right by later voyages, leaning towards the surer pilot', () => {
    const once = remember(EMPTY, chart(home, [25, -70], 200));
    const twice = remember(once, chart(home, [25, -76], 100));
    const [, lon] = chartsFrom(twice).land[0] as Place;
    expect(chartsFrom(twice).land).toHaveLength(1);
    expect(lon).toBeCloseTo(-74.8, 1);
  });
});

describe('a ship that is lost', () => {
  const atlas = remember(EMPTY, lost);
  it('leaves a rumour and no chart', () => {
    expect(atlas).toMatchObject({ voyages: 1, returned: 0, coast: [], winds: [] });
    expect(atlas.rumours).toHaveLength(1);
    expect(pastText(chartsFrom(atlas))).toContain('No chart has come home yet');
    expect(rumourText({ from: 'gomera', course: 225, month: 2, how: 'sunk' })).toBe(
      'A ship left La Gomera in March, steering SW, and was never seen again',
    );
  });
  it('is not remembered for ever', () => {
    const many = Array.from({ length: 9 }).reduce<Atlas>((a) => remember(a, lost), EMPTY);
    expect(many.voyages).toBe(9);
    expect(many.rumours).toHaveLength(5);
  });
  it('says at the end what is kept', () => {
    expect(ending(known(home), { remarks: [], shores: [] })).toContain('Your chart is kept');
    expect(ending(known(lost), { remarks: [], shores: [] })).toContain('only a rumour');
  });
});

describe('the next voyage', () => {
  it('starts no stronger for what is known', () => {
    const [plain, charted] = [createVoyage(4), createVoyage(4, false, chartsFrom(remember(EMPTY, home)))];
    expect({ ...charted, charts: 0 }).toEqual({ ...plain, charts: 0 });
    expect(known(charted).quay).toEqual(known(plain).quay);
  });
  it('varies in ship and season', () => {
    const starts = seeds.map((seed) => createVoyage(seed));
    expect(new Set(starts.map((v) => v.ship)).size).toBe(SHIP_IDS.length);
    for (const v of starts) {
      expect(v.leaves).toBeGreaterThanOrEqual(59);
      expect(v.leaves).toBeLessThanOrEqual(303);
      expect(v.money).toBe(SHIPS[v.ship].purse);
    }
  });
  it('ignores a voyage that is not over', () => {
    expect(remember(EMPTY, createVoyage(1))).toBe(EMPTY);
    expect(attempt(home, { type: 'giveUp' })).toHaveProperty('problem');
  });
});

describe('the saved atlas', () => {
  const atlas = remember(remember(EMPTY, home), lost);
  it('reloads exactly', () => {
    expect(deserialiseAtlas(serialiseAtlas(atlas))).toEqual(atlas);
    const held = new Map<string, string>();
    const saves = createSaves(() => ({
      getItem: (key) => held.get(key) ?? null,
      setItem: (key, text) => void held.set(key, text),
      removeItem: (key) => void held.delete(key),
    }));
    expect(saves.loadAtlas()).toBeUndefined();
    expect(saves.saveAtlas(atlas)).toBe(true);
    expect(saves.loadAtlas()).toEqual(atlas);
    expect(saves.aboard()).toBe(true);
    saves.saveAboard(false);
    expect(saves.aboard()).toBe(false);
    // Until the player says, the device decides whether the sea moves.
    expect(saves.moving()).toBeUndefined();
    for (const moving of [true, false]) {
      saves.saveMoving(moving);
      expect(saves.moving()).toBe(moving);
    }
  });
  it('is not loaded when damaged', () => {
    for (const text of ['', '{"version":1,"atlas":{}}', serialiseAtlas(atlas).replace('"weight"', '"wait"')])
      expect(deserialiseAtlas(text)).toBeUndefined();
  });
});
