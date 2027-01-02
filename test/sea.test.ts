import { describe, expect, it } from 'vitest';
import { SHIP_IDS } from '../src/content/ships.ts';
import { RINGS, SPOKES } from '../src/sim/outlook.ts';
import { angleBetween } from '../src/sim/sphere.ts';
import { boat, type Rig } from '../src/view/boat.ts';
import { BUILDS } from '../src/view/builds.ts';
import { bearingAt, settled, sightOf } from '../src/view/eye.ts';
import { landTriangles } from '../src/view/sea.ts';
import { STRIDE } from '../src/view/shape.ts';
import { TREE, treesOn, wooded } from '../src/view/trees.ts';
import { poseOn, rolled, seaAt, wavesFor } from '../src/view/waves.ts';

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

describe('the sea', () => {
  it('rises with the wind', () => {
    const height = (strength: number, storm = false) =>
      wavesFor(90, strength, storm).reduce((sum, w) => sum + w.height, 0);
    expect(height(0.1)).toBeLessThan(height(0.6));
    expect(height(1)).toBeLessThan(height(1, true));
  });
  it('runs before the wind', () => {
    const [longest] = wavesFor(0, 0.5, false);
    expect(longest?.way[1]).toBeGreaterThan(0.9);
  });
  it('comes towards a ship that sails into it', () => {
    const waves = wavesFor(0, 0.5, false).slice(0, 1);
    const change = (north: number) => {
      const [after] = rolled([3], waves, 0.1, [0, -north]) as [number];
      return after - 3;
    };
    expect(change(5)).toBeLessThan(change(0));
  });
  it('carries the ship', () => {
    const waves = wavesFor(0, 0.5, false);
    const phases = rolled([], waves, 1, [0, 0]);
    const still = poseOn(waves, phases, 90, 0);
    expect(Math.abs(still.pitch)).toBeLessThan(0.5);
    expect(poseOn(waves, phases, 90, 0.1).roll - still.roll).toBeCloseTo(0.1);
    expect(Math.abs(seaAt(waves, phases, 10, 20))).toBeLessThan(5);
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
    expect(settled({ facing: -10, down: 0, away: 1 })).toMatchObject({ facing: 350, away: 32 });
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
