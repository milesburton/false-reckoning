import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Place } from '../src/content/places.ts';
import { SHORE_IDS, SHORES, type ShoreId } from '../src/content/shores.ts';
import { chartsFrom, EMPTY, remember } from '../src/sim/atlas.ts';
import { answer, type CardId, greet, readCard } from '../src/sim/cards.ts';
import { attempt } from '../src/sim/commands.ts';
import { known } from '../src/sim/known.ts';
import { landedOn, seenAshore, shoreAt } from '../src/sim/shores.ts';
import type { Command, Voyage } from '../src/sim/types.ts';
import { advanceDay, createVoyage, playDay } from '../src/sim/voyage.ts';
import { ending, panel } from '../src/ui/panels.ts';
import { PAGE, page } from '../tools/shores-page.ts';

const must = (voyage: Voyage, command: Command): Voyage => {
  const outcome = attempt(voyage, command);
  if ('problem' in outcome) throw new Error(outcome.problem);
  return outcome.voyage;
};
const sailing = (() => {
  let voyage = createVoyage(3, true);
  while (voyage.day < 22) voyage = playDay(voyage);
  const { card: _, ashore: __, ...rest } = voyage;
  return { ...rest, auto: false, promises: [], unrest: 'quiet', unrestSince: 0, money: 200 } as Voyage;
})();
/** Come ashore for the first time at a real place. */
const landing = (truth: Place, change: Partial<Voyage> = {}): Voyage =>
  must({ ...sailing, ...change, truth, sight: { shore: 'new', bearings: [270] } }, { type: 'land' });
const holding = (voyage: Voyage, id: CardId): Voyage => ({
  ...voyage,
  card: { id, who: voyage.crew[0]?.id as number, other: voyage.crew[1]?.id as number },
});
const choose = (voyage: Voyage, option: number): Voyage => {
  const after = answer(voyage, option);
  if (typeof after === 'string') throw new Error(after);
  return after;
};
const food = (voyage: Voyage) =>
  voyage.stores.filter((s) => s.good === 'fresh-food').reduce((sum, s) => sum + s.amount, 0);
const SAN_SALVADOR: Place = [24, -74.4];

describe('a new shore', () => {
  it('is known by where it is', () => {
    const places: readonly (readonly [Place, ShoreId])[] = [
      [[32.3, -64.8], 'bermuda'],
      [[13.1, -59.6], 'barbados'],
      [[19.9, -72], 'taino'],
      [SAN_SALVADOR, 'lucayan'],
      [[15.4, -61.3], 'kalinago'],
      [[5, -52], 'guianas'],
      [[29.9, -81.2], 'florida'],
      [[35, -75.8], 'carolinas'],
      [[39, -74.7], 'lenape'],
      [[41.7, -70], 'wampanoag'],
      [[44.5, -63.4], 'mikmaq'],
      [[48.7, -53], 'beothuk'],
      [[-10, -36], 'elsewhere'],
    ];
    for (const [at, id] of places) expect([at, shoreAt(at)]).toEqual([at, id]);
  });
  it('is never named, or given away, while the voyage lasts', () => {
    const ashore = landing(SAN_SALVADOR);
    expect(ashore.landings).toEqual(['lucayan']);
    expect(landedOn(ashore)).toEqual([]);
    const view = known(ashore);
    expect(view).not.toHaveProperty('landings');
    expect(view.shore?.text).toBe(SHORES.lucayan.seen);
    const told = `${JSON.stringify(view)}${panel(view, () => true)}`;
    for (const id of SHORE_IDS.filter((name) => name !== 'elsewhere')) expect(told).not.toContain(`"${id}"`);
    expect(told).not.toMatch(/Taíno|Lucayan|Kalinago|Wampanoag|Mi’kmaq|Beothuk|Bermuda/);
  });
  it('is deserted in the north in winter', () => {
    const off = (date: number) => seenAshore({ truth: [44.5, -63.4], leaves: date, day: 0 });
    expect(off(20)).toMatchObject({ text: SHORES.mikmaq.winter, quiet: true });
    expect(off(200)).toMatchObject({ text: SHORES.mikmaq.seen, quiet: false });
  });
  it('is described the same way in the docs', () => {
    expect(readFileSync(PAGE, 'utf8')).toBe(page());
  });
  it('has a source for everything said of it', () => {
    for (const id of SHORE_IDS) {
      const { sources, followed, seen } = SHORES[id];
      expect(seen.length * followed.length).toBeGreaterThan(0);
      if (id !== 'elsewhere') expect([id, sources.length > 0]).toEqual([id, true]);
      for (const { url } of sources) expect(url).toMatch(/^https:\/\//);
      expect(`${seen}${followed}`).not.toMatch(/discover/i);
    }
  });
});

describe('what followed', () => {
  it('is told at the end of every voyage that landed, even one that was lost', () => {
    const over = must(landing(SAN_SALVADOR), { type: 'giveUp' });
    expect(landedOn({ ...over, landings: ['lucayan', 'taino', 'lucayan'] })).toEqual(['lucayan', 'taino']);
    const html = ending(known(over), { remarks: [], shores: landedOn(over) });
    expect(html).toContain('Lucayans');
    expect(html).toContain('<details>');
    expect(html).toContain('Peter Martyr');
  });
});

describe('the people of a shore', () => {
  const ashore = landing(SAN_SALVADOR);
  it('are never anybody’s to take', () => {
    const answers = readCard(known(holding(ashore, 'captives')))?.answers ?? [];
    expect(answers.length).toBeGreaterThan(1);
    for (const { label } of answers) expect(label).toMatch(/^No\b/);
    answers.forEach((_, i) => {
      expect(choose(holding(ashore, 'captives'), i).log.at(-1)?.text).toMatch(/^Refused/);
    });
  });
  it('keep away from those who rob or threaten them', () => {
    const robbed = choose(holding(ashore, 'village'), 2);
    expect(robbed.wronged).toBe(true);
    expect(choose(holding(ashore, 'surf'), 1).wronged).toBe(true);
    expect(choose(holding(ashore, 'village'), 0).wronged).toBeUndefined();
    expect(panel(known(robbed), () => true)).toContain('People keep away');
    const later = (v: Voyage) => food(advanceDay({ ...v, stores: [], lastCard: v.day }));
    expect(later({ ...ashore, wronged: true })).toBe(0);
    expect(later(ashore)).toBeGreaterThan(0);
  });
  it('are met only where somebody lives', () => {
    const met = (truth: Place) =>
      Array.from({ length: 60 }, (_, seed) =>
        advanceDay({ ...landing(truth), seed, seen: ['stay', 'reward'], lastCard: -9 }),
      ).filter((v) => ['village', 'trade', 'captives', 'surf', 'bargain'].includes(v.card?.id ?? '')).length;
    expect(met([32.3, -64.8])).toBe(0);
    expect(met(SAN_SALVADOR)).toBeGreaterThan(10);
  });
});

describe('the way home', () => {
  it('may bring half the chart back in a barrel', () => {
    const coast: readonly Place[] = [
      [24, -74],
      [24.5, -74.5],
      [25, -75],
      [25.5, -75.5],
    ];
    const lost = (barrel: boolean): Voyage => ({
      ...must(landing(SAN_SALVADOR), { type: 'giveUp' }),
      ended: { how: 'sunk', text: 'Sunk' },
      coast,
      surveyed: coast,
      ...(barrel ? { barrel: true as const } : {}),
    });
    const kept = (barrel: boolean) => chartsFrom(remember(EMPTY, lost(barrel))).land.length;
    expect(kept(false)).toBe(0);
    expect(kept(true)).toBeGreaterThan(0);
    expect(kept(true)).toBeLessThan(coast.length);
    expect(remember(EMPTY, lost(true)).returned).toBe(0);
    expect(ending(known(lost(true)), { remarks: [], shores: [] })).toContain('the barrel was found');
  });
  it('may be interrupted by a Portuguese captain, but only on the way back', () => {
    const stopped = (change: Partial<Voyage>) =>
      Array.from({ length: 40 }, (_, seed) =>
        greet({ ...landing(SAN_SALVADOR), ashore: 'azores', seen: [], seed, ...change }),
      ).filter((v) => v.card?.id === 'arrest').length;
    expect(stopped({})).toBeGreaterThan(8);
    expect(stopped({ seen: ['arrest'] })).toBe(0);
    const { found: _, ...outward } = landing(SAN_SALVADOR);
    expect(greet({ ...outward, ashore: 'azores' }).card).toBeUndefined();
  });
});
