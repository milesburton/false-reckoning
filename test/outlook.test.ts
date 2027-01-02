import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { PLACES } from '../src/content/places.ts';
import { unpackPiece } from '../src/relief.ts';
import { ACROSS, fromByte, PIECE, pieceName, stepped, toByte, unstepped } from '../src/relief-format.ts';
import { type Outlook, outlook, type Relief, RINGS, ringAt, SPOKES } from '../src/sim/outlook.ts';
import { angleBetween } from '../src/sim/sphere.ts';
import type { Voyage } from '../src/sim/types.ts';
import { createVoyage, playDay } from '../src/sim/voyage.ts';

const FOLDER = 'src/assets/relief';
const pieces = new Map<string, Uint8Array | undefined>();
/** The real land, read from the same files as the game. */
const real: Relief = {
  metres: (lat, lon) => {
    const [south, west] = [Math.floor(lat / PIECE) * PIECE, Math.floor(lon / PIECE) * PIECE];
    const name = pieceName(south, west);
    if (!pieces.has(name)) {
      const file = `${FOLDER}/${name}.bin`;
      pieces.set(
        name,
        existsSync(file) ? unpackPiece(new Uint8Array(gunzipSync(readFileSync(file)))).heights : undefined,
      );
    }
    const heights = pieces.get(name);
    if (!heights) return -60;
    const [row, col] = [Math.floor((south + PIECE - lat) * 240), Math.floor((lon - west) * 240)];
    return fromByte(heights[Math.min(ACROSS - 1, row) * ACROSS + Math.min(ACROSS - 1, col)] as number);
  },
  colour: () => 0x406030,
};
/** A straight coast running north and south, some degrees west of the meridian. */
const coastAt = (edge: number): Relief => ({
  metres: (_, lon) => (lon < edge ? 100 : -30),
  colour: () => 0x102030,
});
const off = (truth: readonly [number, number], more: Partial<Voyage> = {}): Voyage => {
  const { ashore: _, ...start } = createVoyage(7);
  return { ...start, truth, sight: { shore: 'new', bearings: [270] }, ...more };
};
const seen = (voyage: Voyage, relief: Relief): Outlook => {
  const found = outlook(voyage, relief);
  if (!found || found === 'waiting') throw new Error('Nothing to see');
  return found;
};

describe('what can be seen from the ship', () => {
  it('is nothing until the lookout calls land', () => {
    const { sight: _, ...blind } = off([20, -60]);
    expect(outlook(blind, coastAt(-60.1))).toBeUndefined();
  });
  it('waits for the land to arrive', () => {
    expect(outlook(off([20, -60]), { ...coastAt(-61), metres: () => undefined })).toBe('waiting');
  });
  it('gives water beside land the colour of the land', () => {
    const { metres, colours } = seen(off([0, -60]), coastAt(-60.2));
    const first = metres.findIndex((m) => m > 0);
    expect([...colours.subarray((first - SPOKES) * 4, (first - SPOKES) * 4 + 3)]).toEqual([0x10, 0x20, 0x30]);
  });
  it('puts a coast where it is', () => {
    const { nearest } = seen(off([0, -60]), coastAt(-60.2));
    expect(nearest.miles).toBeCloseTo(12, 0);
    expect(angleBetween(nearest.bearing, 270)).toBeLessThan(20);
  });
  it('never gives away a place', () => {
    const view = seen(off([20, -60]), coastAt(-60.1));
    expect(Object.keys(view).sort()).toEqual(['colours', 'growth', 'metres', 'nearest']);
    expect(Object.keys(view.nearest).sort()).toEqual(['bearing', 'miles']);
    expect(view.metres).toHaveLength(SPOKES * RINGS);
  });
  it('keeps her off the beach, and brings her in to anchor', () => {
    const aground = seen(off([0, -60.3]), coastAt(-60.2)).nearest.miles;
    expect(aground).toBeGreaterThan(1);
    const anchored = seen(off([0, -60], { ashore: 'new' }), coastAt(-60.2)).nearest.miles;
    expect(anchored).toBeGreaterThan(0.5);
    expect(anchored).toBeLessThan(2);
  });
  it('looks further at every ring', () => {
    const rings = Array.from({ length: RINGS }, (_, i) => ringAt(i));
    expect(rings.every((miles, i) => i === 0 || miles > (rings[i - 1] as number))).toBe(true);
  });
  it('shows land whenever an automatic voyage is in sight of it', () => {
    let [asked, shown] = [0, 0];
    for (const seed of [3, 7, 11]) {
      let voyage = createVoyage(seed, true);
      let last = '';
      while (!voyage.ended) {
        voyage = playDay(voyage);
        const here = `${voyage.truth}${voyage.ashore}`;
        if (here === last || !(voyage.sight || voyage.ashore)) continue;
        last = here;
        asked++;
        if (Number.isFinite(seen(voyage, real).nearest.miles)) shown++;
      }
    }
    expect(asked).toBeGreaterThan(20);
    expect(shown).toBe(asked);
  }, 60_000);
});

describe('the land files', () => {
  it('keep heights closely in one byte', () => {
    for (const metres of [1, 5, 40, 300, 1500, 3700])
      expect(Math.abs(fromByte(toByte(metres)) - metres)).toBeLessThan(Math.max(1, metres * 0.12));
    expect(fromByte(toByte(0))).toBeLessThanOrEqual(0);
    expect(fromByte(toByte(-3))).toBeLessThan(0);
    expect(toByte(-4000)).toBe(0);
  });
  it('unpack to what was packed', () => {
    const bytes = new Uint8Array([24, 0, 255, 255, 3, 90]);
    expect([...unstepped(stepped(bytes))]).toEqual([...bytes]);
  });
  it('hold the real world', () => {
    expect(real.metres(28.27, -16.64)).toBeGreaterThan(3400); // Teide
    expect(real.metres(27, -45)).toBeLessThan(0);
    expect(Math.abs((real.metres(40.67, -74.4) ?? 0) - 100)).toBeLessThan(100); // New Jersey
    expect(readdirSync(FOLDER).length).toBeGreaterThan(100);
    expect(outlook(createVoyage(1), real)).toMatchObject({ nearest: { miles: expect.any(Number) } });
    expect(PLACES.palos).toBeDefined();
  });
});
