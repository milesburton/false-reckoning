import { describe, expect, it } from 'vitest';
import countries from '../src/content/countries.json' with { type: 'json' };
import type { Place } from '../src/content/places.ts';
import { accountOf, cameAshoreIn, worstError } from '../src/sim/account.ts';
import { attempt } from '../src/sim/commands.ts';
import { milesBetween } from '../src/sim/sphere.ts';
import type { Voyage } from '../src/sim/types.ts';
import { createVoyage, playDay } from '../src/sim/voyage.ts';
import { countryText } from '../src/ui/panels.ts';

const sail = (seed: number): Voyage => {
  let voyage = createVoyage(seed, true);
  while (!voyage.ended) voyage = playDay(voyage);
  return voyage;
};
const all = Array.from({ length: 60 }, (_, i) => sail(i + 1));
const some = (is: (v: Voyage) => boolean) => all.find(is) as Voyage;
const says = (voyage: Voyage) => (accountOf(voyage) ?? []).map((r) => `${r.text}. ${r.why ?? ''}`).join('\n');

describe('the account of the voyage', () => {
  it('is not given while there is still something to hide', () => {
    expect(accountOf(createVoyage(1))).toBeUndefined();
    const { ended: _, ...sailing } = all[0] as Voyage;
    expect(accountOf(sailing)).toBeUndefined();
  });
  it('has something to say about every voyage', () => {
    for (const voyage of all) {
      const remarks = accountOf(voyage) ?? [];
      expect(remarks.length).toBeGreaterThan(2);
      expect(remarks.length).toBeLessThan(9);
      expect(says(voyage)).not.toMatch(/NaN|undefined|Infinity/);
    }
  });
  it('says how near a voyage came that found nothing', () => {
    const near = all.filter((v) => !v.found && /came within/.test(says(v)));
    expect(near.length).toBeGreaterThan(3);
    for (const v of all.filter((v) => v.found)) expect(says(v)).not.toContain('came within');
  });
  it('blames the crew’s worries for a mutiny, and the sea for the drowned', () => {
    expect(says(some((v) => v.ended?.how === 'overthrown'))).toContain('The crew took the ship from you');
    expect(says(some((v) => (v.deaths.overboard ?? 0) > 0))).toContain('to the sea');
  });
  it('blames the current only when it pushed the way she was wrong', () => {
    for (const voyage of all) {
      const remark = accountOf(voyage)?.find(
        (r) => /further (east|west) than you thought$/.test(r.text) && r.why,
      );
      const [wrong] = remark?.text.match(/east|west/) ?? [];
      if (remark?.why?.startsWith('A current')) expect(remark.why.endsWith(`miles ${wrong}`)).toBe(true);
    }
  });
});

describe('where she really was', () => {
  it('finds the worst error', () => {
    const { step, miles } = worstError(all[0] as Voyage);
    const { track, trueTrack } = all[0] as Voyage;
    expect(miles).toBeCloseTo(milesBetween(track[step] as Place, trueTrack[step] as Place));
  });
  it('names the country of today for every landfall, and none without one', () => {
    for (const voyage of all) expect(cameAshoreIn(voyage, countries) !== undefined).toBe(!!voyage.found);
    const at: Place = [18.3, -65.0];
    const moved: Voyage = {
      ...some((v) => !!v.found),
      found: { at, day: 3 },
      track: [at],
      trueTrack: [[18.52, -66.1]],
    };
    expect(cameAshoreIn(moved, countries)).toBe('Puerto Rico');
  });
  it('says people lived there, but not on Bermuda', () => {
    const ashore = (truth: Place) => {
      const { ashore: _, ...afloat } = createVoyage(1);
      const outcome = attempt({ ...afloat, truth, sight: { shore: 'new', bearings: [0] } }, { type: 'land' });
      return 'voyage' in outcome ? outcome.voyage.log.at(-1)?.text : '';
    };
    expect(ashore([32.2, -64.9])).toContain('Nobody lives here');
    expect(ashore([24, -74.4])).toContain('People already live here');
  });
  it('reads properly in a sentence', () => {
    expect(countryText('Haiti')).toBe('what is now Haiti');
    expect(countryText('Dominican Republic')).toBe('what is now the Dominican Republic');
    expect(countryText('Turks and Caicos Islands')).toBe('what is now the Turks and Caicos Islands');
    expect(countryText('France')).toBe('an island that is now part of France');
  });
});
