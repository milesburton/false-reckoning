import { describe, expect, it } from 'vitest';
import type { Place } from '../src/content/places.ts';
import { PORT_IDS, PORTS, portOf } from '../src/content/ports.ts';
import { NO_CHARTS } from '../src/sim/atlas.ts';
import { nextOrder } from '../src/sim/captain.ts';
import { attempt } from '../src/sim/commands.ts';
import { companyOf } from '../src/sim/company.ts';
import { coldAt } from '../src/sim/crew.ts';
import { known } from '../src/sim/known.ts';
import { isHome } from '../src/sim/land.ts';
import { willNotSteer } from '../src/sim/mutiny.ts';
import { deserialise, serialise } from '../src/sim/save.ts';
import type { Voyage } from '../src/sim/types.ts';
import { commandShip, createVoyage, playDay } from '../src/sim/voyage.ts';
import { placeText, welcome } from '../src/ui/panels.ts';
import '../tools/weather.ts';

const from = (seed: number, auto = true) => createVoyage(seed, auto, NO_CHARTS, 'bristol');
const sailed = (seed: number): readonly Voyage[] => {
  const days = [from(seed)];
  while (!days.at(-1)?.ended && days.length < 400) days.push(playDay(days.at(-1) as Voyage));
  return days;
};
const voyages = Array.from({ length: 12 }, (_, i) => sailed(i + 1));

describe('setting out from Bristol', () => {
  it('leaves every voyage from Palos as it was', () => {
    expect(createVoyage(5)).toEqual(createVoyage(5, false, NO_CHARTS, 'palos'));
    expect(createVoyage(5)).not.toHaveProperty('port');
    expect(portOf(createVoyage(5))).toBe('palos');
  });
  it('fits out there, in season, with people of its own', () => {
    for (let seed = 1; seed < 60; seed++) {
      const voyage = from(seed);
      expect(voyage).toMatchObject({ port: 'bristol', ashore: 'bristol', called: ['bristol'] });
      expect(voyage.leaves).toBeGreaterThanOrEqual(PORTS.bristol.season[0]);
      expect(voyage.leaves).toBeLessThanOrEqual(PORTS.bristol.season[1]);
    }
    const quay = known(from(3)).quay;
    expect(new Set(quay.map((s) => s.skill)).size).toBe(6);
    const spanish = new Set(known(createVoyage(3)).quay.map((s) => s.name));
    expect(quay.some((s) => spanish.has(s.name))).toBe(false);
  });
  it('calls one coast home, and not the other', () => {
    expect([isHome([50.2, -5.5], 'bristol'), isHome([37, -7], 'bristol')]).toEqual([true, false]);
    expect([isHome([50.2, -5.5], 'palos'), isHome([37, -7], 'palos')]).toEqual([false, true]);
    const ready = commandShip(from(2));
    expect(ready.sight).toMatchObject({ shore: 'home', town: 'bristol' });
  });
  it('survives being saved, and nobody else’s port does', () => {
    const voyage = from(4);
    expect(deserialise(serialise(voyage))).toEqual(voyage);
    expect(deserialise(serialise({ ...voyage, port: 'atlantis' as 'bristol' }))).toBeUndefined();
  });
  it('calls in Ireland, reaches new land in the north, and mostly gets home', () => {
    const ends = voyages.map((days) => days.at(-1) as Voyage);
    expect(ends.every((v) => v.ended)).toBe(true);
    expect(ends.filter((v) => v.called.includes('kinsale')).length).toBeGreaterThan(9);
    const found = ends.filter((v) => v.found);
    expect(found.length).toBeGreaterThan(4);
    for (const { found: land } of found) expect(land?.at[0]).toBeGreaterThan(42);
    expect(ends.filter((v) => v.ended?.how === 'home').length).toBeGreaterThan(3);
  });
  it('shows ice on many voyages, and sometimes strikes it', () => {
    const icy = (days: readonly Voyage[]) => days.some((v) => companyOf(v).some((s) => s.kind === 'ice'));
    expect(voyages.filter(icy).length).toBeGreaterThan(5);
  });
  it('is never too cold for a voyage in the south', () => {
    expect([coldAt([28, -40]), coldAt([38, -40]), coldAt([51, -30])]).toEqual([0, 0, 1]);
  });
  it('has a crew that will not go west again by way of the north', () => {
    const forced = { homebound: true };
    expect([willNotSteer(forced, 310), willNotSteer({ ...forced, port: 'bristol' }, 310)]).toEqual([
      false,
      true,
    ]);
  });
  it('goes by the charted coast, and looks a little further north', () => {
    const sea = voyages[0]?.find((v) => !v.ashore && v.called.includes('kinsale')) as Voyage;
    const coast = (lat: number, lon: number): Place[] => [0, 1, 2, 3, 4].map((i) => [lat + i / 10, lon]);
    const order = (land: readonly Place[], lat: number) => {
      const { card: _, sight: __, ...clear } = sea;
      const reckoning = { ...sea.reckoning, at: [lat, -30] as const };
      const view = known({ ...clear, reckoning, course: 90, charts: { ...NO_CHARTS, land } });
      return nextOrder({
        ...view,
        company: [],
        canvas: 'plain',
        wind: { ...view.wind, kind: 'fair', from: 90 },
      });
    };
    const both = [...coast(48.1, -60), ...coast(52.1, -55)];
    // The shorter way is the northern edge of what is known, so she tries 55 degrees.
    expect(order(both, 53.5)).toMatchObject({ course: 292.5, why: expect.stringMatching(/shortest/) });
    expect(order(both, 57)).toMatchObject({ course: 247.5, why: expect.stringMatching(/shortest/) });
    // Nothing is learnt from a coast too far south to be on this route.
    expect(order(coast(25, -75), 51)).toMatchObject({ why: 'West, until there is land' });
  });
  it('measures the way from Ireland', () => {
    const at = known(voyages[0]?.find((v) => !v.ashore && v.reckoning.at[1] < -15) as Voyage);
    expect(placeText(at)).toMatch(/miles from Ireland/);
  });
  it('offers both ports, and says what each is like', () => {
    for (const port of PORT_IDS) {
      expect(welcome(NO_CHARTS, false, port)).toContain(PORTS[port].about);
      expect(welcome(NO_CHARTS, false, 'palos')).toContain(PORTS[port].from);
    }
  });
  it('refuses to sail for nowhere', () => {
    expect(attempt(from(1, false), { type: 'setSail', course: 270 })).toHaveProperty('problem');
  });
});
