import { describe, expect, it } from 'vitest';
import { PLACES } from '../src/content/places.ts';
import { SHIP_IDS, SHIPS } from '../src/content/ships.ts';
import { CARELESS, captainWith } from '../src/sim/captain.ts';
import { attempt } from '../src/sim/commands.ts';
import { known, revealed } from '../src/sim/known.ts';
import { isHome, isLand, isNew } from '../src/sim/land.ts';
import { certain, doubt, reckon, takeSight } from '../src/sim/reckoning.ts';
import { driveIn, speedFor } from '../src/sim/sailing.ts';
import { deserialise, serialise } from '../src/sim/save.ts';
import { courseTo, milesBetween, offset, shift, turn } from '../src/sim/sphere.ts';
import { weight } from '../src/sim/stores.ts';
import type { Command, Voyage } from '../src/sim/types.ts';
import { advanceDay, type Captain, commandShip, createVoyage, playDay } from '../src/sim/voyage.ts';
import { climateAt, windAt } from '../src/sim/winds.ts';

const must = (voyage: Voyage, command: Command): Voyage => {
  const outcome = attempt(voyage, command);
  if ('problem' in outcome) throw new Error(outcome.problem);
  return outcome.voyage;
};
const refused = (voyage: Voyage, command: Command) => {
  const outcome = attempt(voyage, command);
  return 'problem' in outcome ? outcome.problem : undefined;
};
const sailOut = (seed: number, captain?: Captain): Voyage => {
  let voyage = createVoyage(seed, true);
  while (!voyage.ended && voyage.day < 600) voyage = advanceDay(commandShip(voyage, captain));
  return voyage;
};
const days = (voyage: Voyage, n: number): Voyage =>
  Array.from({ length: n }).reduce<Voyage>((v) => playDay(v), voyage);

/** Ready to sail, with everyone the quay offers up to a number, and money to spare. */
const crewed = (seed: number, people = 9): Voyage =>
  known(createVoyage(seed))
    .quay.slice(0, people)
    .reduce<Voyage>((v, s) => must(v, { type: 'hire', id: s.id }), { ...createVoyage(seed), money: 900 });

describe('the sphere', () => {
  it('measures real distances', () => {
    // A minute of latitude is a nautical mile; London to New York is about 3,000.
    expect(milesBetween([0, 0], [1, 0])).toBeCloseTo(60, 0);
    expect(milesBetween([51.5, 0], [40.7, -74])).toBeGreaterThan(2950);
    expect(milesBetween([51.5, 0], [40.7, -74])).toBeLessThan(3080);
  });
  it('moves and measures the same way', () => {
    const to = shift([28, -17], -40, -300);
    const [north, east] = offset([28, -17], to);
    expect(north).toBeCloseTo(-40);
    expect(east).toBeCloseTo(-300);
    expect(courseTo([28, -17], [28, -40])).toBeCloseTo(270);
    expect(turn(-10)).toBe(350);
  });
});

describe('the map', () => {
  it('knows land from sea, old from new', () => {
    expect([isLand([40, -4]), isLand([28, -40]), isLand([28, -81.5]), isLand([22.3, -79])]).toEqual([
      true,
      false,
      true,
      true,
    ]);
    expect([isNew([28, -80]), isNew([28, -17]), isNew([37, -25])]).toEqual([true, false, false]);
    expect([isHome([37, -7], 'palos'), isHome([28, -17], 'palos')]).toEqual([true, false]);
  });
  it('has no land in the middle of the ocean', () => {
    // Bermuda lies just west of this, and Sable Island just north.
    for (let lat = 20; lat < 43.5; lat += 0.1)
      for (let lon = -64; lon < -32; lon += 0.1) expect(isLand([lat, lon])).toBe(false);
  });
  it('keeps every harbour in open water', () => {
    for (const { at } of Object.values(PLACES)) expect(isLand(at)).toBe(false);
  });
});

describe('wind', () => {
  it('blows west in the south and east in the north', () => {
    for (const month of [1, 4, 7, 10]) {
      expect(climateAt([18, -40], month)[0]).toBeLessThan(-0.3);
      expect(climateAt([42, -40], month)[0]).toBeGreaterThan(0.1);
    }
  });
  it('changes smoothly from month to month and place to place', () => {
    for (let month = 0; month < 12; month += 0.1)
      for (let lat = 5; lat < 50; lat += 1) {
        const [now, later] = [
          climateAt([lat, -40], month),
          climateAt([lat + 0.1, -40.1], (month + 0.1) % 12),
        ];
        for (const [i, n] of now.entries()) expect(Math.abs(n - (later[i] as number))).toBeLessThan(0.06);
      }
  });
  it('will not let a ship sail into it', () => {
    const wind = { from: 60, strength: 0.6, metres: 6, kind: 'fair' } as const;
    const drive = driveIn('plain', wind);
    expect(drive(60)).toBeLessThan(0.1);
    expect(drive(200)).toBeGreaterThan(0.8);
  });
  it('is the same every time', () => {
    expect(windAt({ seed: 5 }, 9, [30, -30])).toEqual(windAt({ seed: 5 }, 9, [30, -30]));
  });
});

describe('sailing', () => {
  const blow = (metres: number, kind: 'fair' | 'storm' = 'fair') => ({
    from: 0,
    strength: 0.5,
    metres,
    kind,
  });
  const knots = (...of: Parameters<typeof speedFor>) => speedFor(...of) * 1.944;
  it('goes faster in more wind, but never far past what her length allows', () => {
    const speeds = [2, 4, 7, 10, 13].map((metres) => knots('plain', 'plain', 120, blow(metres)));
    expect(speeds).toEqual([...speeds].sort((a, b) => a - b));
    expect(speeds[2]).toBeGreaterThan(4);
    expect(knots('plain', 'press', 120, blow(13))).toBeLessThan(2.43 * Math.sqrt(SHIPS.plain.long));
  });
  it('is best with the wind on the side or a little behind, not straight astern', () => {
    expect(knots('plain', 'plain', 110, blow(7))).toBeGreaterThan(knots('plain', 'plain', 180, blow(7)));
    expect(knots('plain', 'plain', 110, blow(7))).toBeGreaterThan(knots('plain', 'plain', 60, blow(7)));
  });
  it('answers to more sail', () => {
    const [easy, plain, press] = (['easy', 'plain', 'press'] as const).map((canvas) =>
      speedFor('old', canvas, 120, blow(6)),
    ) as [number, number, number];
    expect(easy).toBeLessThan(plain);
    expect(plain).toBeLessThan(press);
  });
  it('differs by hull: the narrow ship is quickest and lies closest to the wind', () => {
    const at = (course: number) =>
      SHIP_IDS.reduce((a, b) =>
        speedFor(b, 'plain', course, blow(7)) > speedFor(a, 'plain', course, blow(7)) ? b : a,
      );
    expect([50, 90, 120].map(at)).toEqual(['quick', 'quick', 'quick']);
  });
});

describe('reckoning', () => {
  const west = (seed: number, n: number) => {
    let guess = certain([28, -17]);
    for (let day = 0; day < n; day++) guess = reckon(guess, seed, day, 270, 120);
    return guess;
  };
  it('grows less sure each day', () => {
    expect(doubt(west(1, 20)).east).toBeGreaterThan(doubt(west(1, 5)).east * 2);
  });
  it('learns only north and south from the stars', () => {
    const before = west(3, 20);
    const after = takeSight(before, [27, -55], 3, 20, true);
    expect(doubt(after).east).toBe(doubt(before).east);
    expect(after.at[1]).toBe(before.at[1]);
    expect(doubt(after).north).toBeLessThan(doubt(before).north);
    expect(doubt(after).north).toBeLessThan(doubt(takeSight(before, [27, -55], 3, 20, false)).north);
  });
});

describe('what is known', () => {
  // Mid-ocean: near a known coast the pilot rightly knows the position.
  const lost = days(createVoyage(4, true), 28);
  it('never holds the real position or the means to work it out', () => {
    const view = known(lost);
    expect(view.sight).toBeUndefined();
    expect(JSON.stringify(view)).not.toContain(JSON.stringify(lost.truth[1]));
    for (const key of ['truth', 'trueTrack', 'landings', 'seed']) expect(view).not.toHaveProperty(key);
  });
  it('is revealed only at the end', () => {
    expect(revealed(lost)).toBeUndefined();
    expect(revealed(must(lost, { type: 'giveUp' }))).toEqual(lost.trueTrack);
  });
});

describe('orders', () => {
  const start = createVoyage(1);
  it('refuses what cannot be done', () => {
    expect(refused(start, { type: 'buy', good: 'wine', amount: 500 })).toBe('Not enough money');
    expect(refused({ ...start, money: 9999 }, { type: 'buy', good: 'water', amount: 200 })).toBe(
      'The hold is full',
    );
    expect(refused(start, { type: 'buy', good: 'water', amount: 0.5 })).toBeDefined();
    expect(refused(start, { type: 'steer', course: 90 })).toBeDefined();
    expect(refused(start, { type: 'land' })).toBeDefined();
    expect(refused(start, { type: 'mend', part: 'hull' })).toBe('Nothing to mend');
    expect(refused(must(start, { type: 'giveUp' }), { type: 'buy', good: 'water', amount: 1 })).toBe(
      'The voyage is over',
    );
  });
  it('mends with spares', () => {
    const holed = must({ ...start, hull: 50 }, { type: 'buy', good: 'timber', amount: 1 });
    const mended = must(holed, { type: 'mend', part: 'hull' });
    expect(mended.hull).toBeGreaterThan(50);
    expect(refused(mended, { type: 'mend', part: 'hull' })).toBe('There is no timber aboard');
  });
  it('ends empty-handed at home, or in triumph once land is found', () => {
    const { ashore: _, ...afloat } = start;
    const near: Voyage = { ...afloat, sight: { shore: 'home', bearings: [0] } };
    expect(must(near, { type: 'land' }).ended?.how).toBe('empty-handed');
    expect(must({ ...near, found: { at: [26, -78], day: 30 } }, { type: 'land' }).ended?.how).toBe('home');
  });
});

describe('whole voyages', () => {
  it('starve without stores', () => {
    const empty = days(must(crewed(2), { type: 'setSail', course: 250 }), 40);
    expect(empty.ended?.how).toMatch(/lost|overthrown/);
  });
  it('are the same for the same seed', () => {
    expect(sailOut(12)).toEqual(sailOut(12));
  });
  it('reload exactly as they were saved', () => {
    const middle = days(createVoyage(9, true), 30);
    const back = deserialise(serialise(middle)) as Voyage;
    expect(back).toEqual(middle);
    expect(days(back, 40)).toEqual(days(middle, 40));
  });
  it('are not loaded when damaged', () => {
    for (const text of [
      '',
      '{}',
      'null',
      '{"version":4,"voyage":{}}',
      serialise(createVoyage(1)).replace('"version":4', '"version":99'),
    ])
      expect(deserialise(text)).toBeUndefined();
  });
  it('end, reward care, and keep the smudge honest', () => {
    let [inside, asked] = [0, 0];
    const careful = Array.from({ length: 250 }, (_, i) => {
      let voyage = createVoyage(i + 1, true);
      while (!voyage.ended && voyage.day < 600) {
        voyage = playDay(voyage);
        expect(isLand(voyage.truth)).toBe(false);
        expect(weight(voyage.stores)).toBeLessThanOrEqual(SHIPS[voyage.ship].hold + 1e-6);
        const [north, east] = offset(voyage.truth, voyage.reckoning.at);
        const d = doubt(voyage.reckoning);
        asked++;
        if (Math.hypot(north / d.north, east / d.east) <= 2) inside++;
      }
      return voyage;
    });
    const careless = Array.from({ length: 250 }, (_, i) => sailOut(i + 1, captainWith(CARELESS)));
    const home = (voyages: readonly Voyage[]) =>
      voyages.filter((v) => v.ended?.how === 'home').length / voyages.length;
    expect([...careful, ...careless].every((v) => v.ended)).toBe(true);
    expect(home(careful)).toBeGreaterThan(0.4);
    expect(home(careful)).toBeLessThan(0.75);
    expect(home(careless)).toBeLessThan(0.15);
    expect(inside / asked).toBeGreaterThan(0.85);
    expect(inside / asked).toBeLessThan(0.99);
  });
});
