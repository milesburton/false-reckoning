import { describe, expect, it } from 'vitest';
import { known } from '../src/sim/known.ts';
import { clearNight } from '../src/sim/reckoning.ts';
import { deserialise, serialise } from '../src/sim/save.ts';
import type { Voyage } from '../src/sim/types.ts';
import { createVoyage, playDay } from '../src/sim/voyage.ts';
import { isShelved, STORM, shelve, swellFrom, weatherAt, yearFor } from '../src/sim/weather.ts';
import { windAt } from '../src/sim/winds.ts';
import { ending, WEATHER_CREDIT, welcome } from '../src/ui/panels.ts';
import { packed, unpacked, YEARS } from '../src/weather-format.ts';

const days = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => from + i);
const mean = (values: readonly number[]) => values.reduce((a, b) => a + b, 0) / values.length;
const old = ({ year: _, ...voyage }: Voyage): Voyage => voyage;
const sailed = (voyage: Voyage, n: number): Voyage => days(0, n).reduce<Voyage>((v) => playDay(v), voyage);

describe('recorded weather', () => {
  it('has every year, and spreads voyages over all of them', () => {
    expect(YEARS.every(isShelved)).toBe(true);
    expect(new Set(days(0, 500).map(yearFor)).size).toBe(YEARS.length);
  });
  it('blows west in the trades and east further north, in every year', () => {
    for (const year of YEARS) {
      const east = (lat: number) => mean(days(59, 400).map((day) => weatherAt(year, day, [lat, -40]).east));
      expect(east(15)).toBeLessThan(-4);
      expect(east(45)).toBeGreaterThan(1);
    }
  });
  it('storms more in a northern winter than in the trades', () => {
    const storms = (lat: number, from: number, to: number) =>
      mean(
        YEARS.flatMap((year) =>
          days(from, to).map((day) => (weatherAt(year, day, [lat, -35]).height >= STORM ? 1 : 0)),
        ),
      );
    expect(storms(45, 330, 420)).toBeGreaterThan(0.15);
    expect(storms(18, 330, 420)).toBeLessThan(0.02);
    expect(storms(45, 170, 240)).toBeLessThan(storms(45, 330, 420) / 2);
  });
  it('goes on for as long as a voyage might', () => {
    for (const day of [0, 59, 514, 515, 900, 2000])
      expect(Number.isFinite(weatherAt(1985, day, [30, -40]).height)).toBe(true);
  });
  it('sends a swell from heavy weather, but not into the middle of it', () => {
    const near = days(300, 420).map((day) => ({ day, swell: swellFrom(1985, day, [40, -35]) }));
    expect(near.some(({ swell }) => swell !== undefined)).toBe(true);
    for (const { day, swell } of near)
      if (weatherAt(1985, day, [40, -35]).height >= STORM) expect(swell).toBeUndefined();
  });
  it('packs and unpacks', () => {
    expect(unpacked.wind(packed.wind(-7.4))).toBe(-7);
    expect(unpacked.cloud(packed.cloud(0.8))).toBe(0.75);
    expect([0, 1.5, 9, 80].map((mm) => unpacked.rain(packed.rain(mm)))).toEqual([0, 1, 6, 25]);
    expect(() => shelve(1985, new Uint8Array(3))).toThrow('damaged');
    expect(() => weatherAt(1999, 100, [30, -30])).toThrow('not been fetched');
  });
  it('hides the stars behind cloud', () => {
    const nights = (cloud: number, pilot: boolean) =>
      days(0, 200).filter((day) =>
        clearNight(3, day, { from: 0, strength: 0.5, metres: 5, kind: 'fair', cloud }, pilot),
      ).length;
    expect(nights(1, true)).toBe(0);
    expect(nights(0, false)).toBe(200);
    expect(nights(0.5, true)).toBeGreaterThan(nights(0.5, false));
  });
});

describe('the year', () => {
  it('is never told to the people aboard', () => {
    expect(known(createVoyage(4))).not.toHaveProperty('year');
  });
  it('is told at the end, with the credit its licence asks for', () => {
    const view = known(createVoyage(4));
    expect(ending(view, { remarks: [], shores: [], year: 1985 })).toContain('<b>1985</b>');
    for (const html of [
      welcome(view.charts),
      ending(view, { remarks: [], shores: [], year: 1985 }),
      WEATHER_CREDIT,
    ]) {
      expect(html).toContain('Contains modified Copernicus Climate Change Service information');
      expect(html).toContain('Neither the European Commission nor ECMWF is responsible');
    }
    expect(ending(view, { remarks: [], shores: [] })).not.toContain('Copernicus');
  });
  it('is kept in a save, and older saves still sail by averages', () => {
    const now = sailed(createVoyage(4, true), 12);
    expect(deserialise(serialise(now))).toEqual(now);
    const before = sailed(old(createVoyage(4, true)), 12);
    expect(deserialise(serialise(before))?.year).toBeUndefined();
    expect(windAt(before, 100, [30, -30]).cloud).toBeUndefined();
    expect(deserialise(serialise({ ...now, year: 1492 }))).toBeUndefined();
  });
});
