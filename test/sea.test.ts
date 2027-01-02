import { describe, expect, it } from 'vitest';
import { SHIP_IDS, SHIPS } from '../src/content/ships.ts';
import { RINGS, SPOKES } from '../src/sim/outlook.ts';
import { angleBetween } from '../src/sim/sphere.ts';
import { boat, type Rig } from '../src/view/boat.ts';
import { BUILDS } from '../src/view/builds.ts';
import { CHOPS, chopAt, chopFor, laceOf, ruffled, TILES } from '../src/view/chop.ts';
import { bearingAt, settled, sightOf } from '../src/view/eye.ts';
import { heelOf, hullOf, pushOn, ridden, settledOn } from '../src/view/float.ts';
import { landTriangles } from '../src/view/sea.ts';
import { STRIDE } from '../src/view/shape.ts';
import { skyFor } from '../src/view/skies.ts';
import { TREE, treesOn, wooded } from '../src/view/trees.ts';
import { rarely, rolled, seaAt, seaFor, unevenness, wavesFor, whiteFor } from '../src/view/waves.ts';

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

const sizeOf = (rig: Rig) => {
  const { corners } = boat(rig);
  const reach = (axis: number, made?: number) => {
    let [low, high] = [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
    for (let i = 0; i < corners.length; i += STRIDE) {
      if (made !== undefined && corners[i + 11] !== made) continue;
      low = Math.min(low, corners[i + axis] as number);
      high = Math.max(high, corners[i + axis] as number);
    }
    return { low, high };
  };
  return { corners, reach };
};

describe('the four ships', () => {
  it('are each sound, however they are rigged and worn', () => {
    for (const ship of SHIP_IDS)
      for (const canvas of ['easy', 'plain', 'press'] as const)
        for (const [storm, anchored, worn] of [
          [false, false, 100],
          [true, false, 50],
          [false, true, 5],
        ] as const) {
          const { corners, triangles } = boat({
            ...RIG,
            ship,
            canvas,
            storm,
            anchored,
            sails: worn,
            hull: worn,
          });
          expect(corners.every(Number.isFinite)).toBe(true);
          expect(triangles.every((i) => i < corners.length / STRIDE)).toBe(true);
        }
  });
  it('keep their decks inside their sides', () => {
    for (const ship of SHIP_IDS) {
      const { reach } = sizeOf({ ...RIG, ship });
      // Planks of the deck are made of 2, and those of the hull of 1.
      expect(reach(2, 2).high).toBeLessThan(reach(2, 1).high);
      expect(reach(0, 2).high).toBeLessThan(reach(0, 1).high);
    }
  });
  it('differ: the nao is the tallest, and the lateen caravel the lowest and narrowest', () => {
    const tall = Object.fromEntries(
      SHIP_IDS.map((ship) => [ship, sizeOf({ ...RIG, ship }).reach(1, 1).high]),
    );
    expect(Math.max(...Object.values(tall))).toBe(tall.roomy);
    expect(Math.min(...SHIP_IDS.map((id) => BUILDS[id].beam))).toBe(BUILDS.quick.beam);
    expect(BUILDS.quick.masts.every(({ sail }) => sail.kind === 'lateen')).toBe(true);
    expect(BUILDS.old.masts).toHaveLength(4);
  });
  it('show damage, worn sails and a full hold', () => {
    const parts = (change: Partial<Rig>) => boat({ ...RIG, ...change }).triangles.length;
    expect(parts({ hull: 30 })).toBeGreaterThan(parts({ hull: 100 }));
    expect(parts({ sails: 20 })).toBeGreaterThan(parts({ sails: 100 }));
    expect(parts({ cargo: 1 })).toBeGreaterThan(parts({ cargo: 0 }));
  });
});

describe('the ship', () => {
  it('is sound however she is rigged', () => {
    for (const canvas of ['easy', 'plain', 'press'] as const)
      for (const wind of [0, 45, 90, 180, 300])
        for (const [storm, anchored] of [
          [false, false],
          [true, false],
          [false, true],
        ] as const) {
          const { corners, triangles } = boat({ ...RIG, canvas, wind, storm, anchored });
          expect(corners.every(Number.isFinite)).toBe(true);
          expect(triangles.every((i) => i < corners.length / STRIDE)).toBe(true);
        }
  });
  it('carries as many people as are aboard', () => {
    const size = (people: number) => boat({ ...RIG, people }).triangles.length;
    expect(size(10) - size(9)).toBe(size(5) - size(4));
    expect(size(10)).toBeGreaterThan(size(9));
  });
  it('catches the wind on the side it comes from', () => {
    const middle = (wind: number) => {
      const { corners } = boat({ ...RIG, wind });
      let [sum, n] = [0, 0];
      for (let i = 0; i < corners.length; i += STRIDE)
        if (corners[i + 11] === 3) {
          sum += corners[i + 2] as number;
          n++;
        }
      return sum / n;
    };
    expect(middle(90)).toBeLessThan(-0.1);
    expect(middle(270)).toBeGreaterThan(0.1);
  });
});

const FLAT = { from: 0, height: 0 };
describe('the sea', () => {
  it('is as high as the wind makes it', () => {
    // A full sea is 0.243 times the square of the wind over gravity.
    expect(seaFor(10).height).toBeCloseTo(2.48, 1);
    // A strong wind runs out of sea to work on.
    expect(seaFor(25).height).toBeLessThan((0.243 * 25 ** 2) / 9.81);
  });
  it('adds up to that height', () => {
    for (const metres of [4, 10, 18])
      expect(unevenness(wavesFor(90, metres, FLAT)) * 4).toBeCloseTo(seaFor(metres).height, 5);
  });
  it('never folds over itself', () => {
    for (const metres of [1, 5, 10, 20, 30]) {
      const steep = wavesFor(90, metres, { from: 0, height: 2.4 }).reduce(
        (sum, { length, height }) => sum + (2 * Math.PI * height) / length,
        0,
      );
      expect(steep).toBeLessThan(1);
    }
  });
  it('whitens with the wind, and only on the highest crests', () => {
    expect(whiteFor(3)).toBeLessThan(0.001);
    expect(whiteFor(15)).toBeGreaterThan(0.02);
    expect(rarely(0.0228)).toBeCloseTo(2, 1);
  });
  it('runs before the wind', () => {
    const [longest] = wavesFor(0, 5, FLAT);
    expect(longest?.way[1]).toBeGreaterThan(0.9);
  });
  it('comes towards a ship that sails into it', () => {
    const waves = wavesFor(0, 5, FLAT).slice(0, 1);
    const change = (north: number) => {
      const [after] = rolled([3], waves, 0.1, [0, -north]) as [number];
      return after - 3;
    };
    expect(change(5)).toBeLessThan(change(0));
  });
  it('stays near its middle height', () => {
    const waves = wavesFor(0, 5, FLAT);
    expect(Math.abs(seaAt(waves, rolled([], waves, 1, [0, 0]), 10, 20))).toBeLessThan(5);
  });
});

describe('how she floats', () => {
  const hulls = Object.fromEntries(SHIP_IDS.map((ship) => [ship, hullOf(BUILDS[ship], 0.6)]));
  it('rolls each ship at her own pace, the round nao slowest', () => {
    const rolls = SHIP_IDS.map((ship) => hulls[ship]?.roll as number);
    expect(Math.max(...rolls)).toBe(hulls.roomy?.roll);
    expect(Math.min(...rolls)).toBeGreaterThan(3);
    expect(Math.max(...rolls)).toBeLessThan(10);
  });
  it('is the same hull that the rules sail', () => {
    for (const ship of SHIP_IDS) {
      const { long, wide, deep, canvas } = hulls[ship] as ReturnType<typeof hullOf>;
      const rules = SHIPS[ship];
      expect([long, wide, deep]).toEqual(
        [rules.long, rules.wide, rules.deep].map((n) => expect.closeTo(n, 0)),
      );
      expect(canvas / rules.sail).toBeCloseTo(1, 1);
    }
  });
  it('steadies her with a full hold', () => {
    expect(hullOf(BUILDS.plain, 1).stiff).toBeGreaterThan(hullOf(BUILDS.plain, 0).stiff);
  });
  it('leans her away from the wind, and more in more wind', () => {
    const hull = hullOf(BUILDS.plain, 0.6);
    // Wind from starboard puts the port side down.
    expect(heelOf(hull, 8, 90, 1)).toBeLessThan(0);
    expect(heelOf(hull, 8, 270, 1)).toBeGreaterThan(0);
    expect(Math.abs(heelOf(hull, 12, 90, 1))).toBeGreaterThan(Math.abs(heelOf(hull, 6, 90, 1)));
    expect(Math.abs(heelOf(hull, 8, 0, 1))).toBeCloseTo(0);
  });
  it('lifts her bow to a wave ahead, and rolls her away from one abeam', () => {
    const wave = [{ way: [0, -1] as const, length: 120, height: 2 }];
    const hull = hullOf(BUILDS.plain, 0.6);
    // The sea rises to the north of her.
    expect(pushOn(hull, wave, [0], 0, 0).pitch).toBeGreaterThan(0.05);
    expect(pushOn(hull, wave, [0], 270, 0).roll).toBeLessThan(-0.05);
  });
  it('hardly feels waves much shorter than she is', () => {
    const push = (length: number) =>
      Math.abs(
        pushOn(hullOf(BUILDS.plain, 0.6), [{ way: [0, -1], length, height: 0.2 }], [Math.PI / 2], 0, 0).rise,
      );
    expect(push(5)).toBeLessThan(push(100) * 0.1);
  });
  it('comes to rest, and never turns over in a gale', () => {
    const hull = hullOf(BUILDS.quick, 0);
    let ride = settledOn({ rise: 0, pitch: 0, roll: 0.3 });
    for (let i = 0; i < 400; i++) ride = ridden(hull, ride, { rise: 0, pitch: 0, roll: 0 }, 0.25);
    expect(Math.abs(ride.roll)).toBeLessThan(0.001);
    const waves = wavesFor(0, 20, { from: 300, height: 2.4 });
    let phases = rolled([], waves, 1, [0, 0]);
    let worst = 0;
    for (let i = 0; i < 6000; i++) {
      phases = rolled(phases, waves, 0.05, [2, 0]);
      ride = ridden(hull, ride, pushOn(hull, waves, phases, 90, 0), 0.05);
      worst = Math.max(worst, Math.abs(ride.roll));
    }
    expect(worst).toBeGreaterThan(0.1);
    expect(worst).toBeLessThan(0.75);
  });
});

describe('the eye', () => {
  it('sees the way it faces in the middle', () => {
    for (const facing of [0, 90, 200, 359]) {
      const sight = sightOf({ facing, down: 5, away: 60 }, 900, 700);
      expect(angleBetween(bearingAt(sight, 0, 0), facing)).toBeLessThan(0.01);
      expect(angleBetween(bearingAt(sight, 0.9, 0), facing + 20)).toBeLessThan(15);
      expect(sight.at[1]).toBeGreaterThan(0);
    }
  });
  it('stays out of the water and off the deck', () => {
    for (const down of [-90, -10, 0, 90])
      for (const away of [1, 60, 9999])
        expect(sightOf({ facing: 10, down, away }, 400, 800).at[1]).toBeGreaterThan(2);
    expect(settled({ facing: -10, down: 0, away: 1 })).toMatchObject({ facing: 350, away: 13 });
  });
});

describe('the land mesh', () => {
  it('leaves out the open sea, and joins up behind', () => {
    const metres = new Float32Array(SPOKES * RINGS).fill(-5);
    expect(landTriangles(metres)).toHaveLength(0);
    metres[5 * SPOKES] = 10;
    const list = landTriangles(metres);
    expect(list).toHaveLength(4 * 6);
    expect(list.includes(6 * SPOKES - 1)).toBe(true);
  });
});

describe('the trees', () => {
  const shore = (colour: readonly [number, number, number], growth: 'palms' | 'firs' = 'palms') => {
    const metres = new Float32Array(SPOKES * RINGS).fill(-5);
    const colours = new Uint8Array(SPOKES * RINGS * 4);
    metres.fill(20, 30 * SPOKES);
    for (let i = 0; i < SPOKES * RINGS; i++) colours.set(colour, i * 4);
    return treesOn({ metres, colours, growth, nearest: { miles: 1, bearing: 0 } });
  };
  it('grow where the satellite sees woods', () => {
    expect(wooded(30, 60, 30)).toBe(1);
    expect(wooded(190, 170, 130)).toBe(0);
    expect(wooded(240, 245, 250)).toBe(0);
    expect(shore([30, 60, 30]).length).toBeGreaterThan(4 * shore([190, 170, 130]).length);
  });
  it('stand on land, and palms do not grow in the north', () => {
    const list = shore([30, 60, 30], 'firs');
    for (let i = 0; i < list.length; i += TREE) {
      expect(list[i + 1]).toBeGreaterThanOrEqual(30);
      expect(list[i + 3]).toBeGreaterThanOrEqual(4);
    }
  });
});

describe('the surface of the sea', () => {
  it('has small waves that fit their square a whole number of times', () => {
    for (const tile of [0, 1] as const)
      for (const { across } of chopFor(tile, 73)) {
        expect(across.every(Number.isInteger)).toBe(true);
        expect(Math.hypot(...across)).toBeGreaterThan(0);
      }
  });
  it('is as rough as the wind makes it', () => {
    for (const metres of [3, 12]) {
      const waves = chopAt(1, 200, metres, 40);
      let sum = 0;
      for (let i = 0; i < CHOPS; i++) sum += (waves[i * 4 + 3] as number) ** 2 / 2;
      expect(sum).toBeCloseTo(ruffled(metres) * TILES[1].share, 5);
    }
  });
  it('has foam with holes in it', () => {
    const lace = laceOf(64);
    expect(Math.min(...lace)).toBeLessThan(60);
    expect(Math.max(...lace)).toBeGreaterThan(200);
  });
  it('lies under the sky of the day', () => {
    expect([0.1, 0.5, 0.8, 1].map((cloud) => skyFor(cloud, false))).toEqual([
      'clear',
      'fair',
      'broken',
      'grey',
    ]);
    expect(skyFor(0.1, true)).toBe('storm');
  });
});
