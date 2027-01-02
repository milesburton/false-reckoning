import type { Company, Seen } from '../sim/company.ts';
import { RINGS, SPOKES } from '../sim/outlook.ts';
import { noise } from '../sim/random.ts';
import type { Rig } from './boat.ts';

/** What the picture needs to put something on the water. Metres are east and south of the ship. */
export type Model =
  | { readonly kind: 'ice'; readonly seed: number; readonly size: number }
  | { readonly kind: 'ship'; readonly rig: Rig }
  | { readonly kind: 'whale' | 'dolphin' | 'gull' | 'petrel' };
export interface Thing {
  readonly model: Model;
  readonly east: number;
  readonly south: number;
  /** Metres its middle is above the water it floats on, or above still water for a bird. */
  readonly lift: number;
  readonly course: number;
  readonly pitch: number;
  readonly roll: number;
  /** From 0, when it is not there, to 1. */
  readonly size: number;
  /** How fast and how far wings beat, and where in the beat they are. */
  readonly flap?: readonly [number, number, number];
  /** Whether it rides the waves, and how much. */
  readonly rides: number;
}
/** Spray, or the breath of a whale. */
export interface Puff {
  readonly east: number;
  readonly south: number;
  readonly up: number;
  readonly wide: number;
  readonly tall: number;
  readonly thick: number;
}
export interface Gathering {
  readonly things: readonly Thing[];
  readonly puffs: readonly Puff[];
  /** How thick the floating weed is. */
  readonly weed: number;
}

const RAD = Math.PI / 180;
const MILE = 1852;
/** Things farther than this from the ship come round again on the other side, so that a long look never empties the sea. */
const REACH = 3600;
/** Seconds to come into sight and to go. */
const COMES = 2.5;

interface Met extends Seen {
  /** How far it has moved past the ship, in metres. */
  readonly moved: readonly [number, number];
  readonly here: number;
}
export type Meeting = ReadonlyMap<string, Met>;

const keyOf = ({ kind, seed }: Seen): string => `${kind} ${seed}`;
const wrapped = (n: number): number => ((((n + REACH) % (2 * REACH)) + 2 * REACH) % (2 * REACH)) - REACH;
/** Metres a second over the water, and the share of the ship's own way that is lost: whales and ships keep company a while. */
const PACE: Readonly<Record<Company, readonly [number, number]>> = {
  ice: [0.15, 1],
  ship: [2.2, 0.55],
  whales: [1.2, 0.35],
  dolphins: [0, 0],
  birds: [0, 0],
  weed: [0, 0],
};

/** Moves everything on by some seconds, brings in what is new and lets go what has gone. */
export const met = (
  before: Meeting,
  company: readonly Seen[],
  seconds: number,
  [east, south]: readonly [number, number],
  still: boolean,
): Meeting => {
  const now = new Map<string, Met>();
  const wanted = new Map(company.map((seen) => [keyOf(seen), seen]));
  for (const [key, had] of before) {
    const here = Math.min(1, had.here + (wanted.has(key) ? seconds : -seconds) / COMES);
    if (still ? !wanted.has(key) : here <= 0) continue;
    const [own, lost] = PACE[had.kind];
    now.set(key, {
      ...had,
      here: still ? 1 : here,
      moved: [
        had.moved[0] + (Math.sin(had.heading * RAD) * own - east * lost) * seconds,
        had.moved[1] - (Math.cos(had.heading * RAD) * own + south * lost) * seconds,
      ],
    });
  }
  for (const [key, seen] of wanted)
    if (!now.has(key)) now.set(key, { ...seen, moved: [0, 0], here: still ? 1 : 0.01 });
  return now;
};

const between = (from: number, to: number, share: number): number => {
  const t = Math.max(0, Math.min(1, (share - from) / (to - from)));
  return t * t * (3 - 2 * t);
};
const SHIPS = ['plain', 'quick', 'plain', 'roomy', 'quick', 'old'] as const;

export interface Around {
  readonly time: number;
  readonly course: number;
  readonly wind: { readonly from: number; readonly strength: number; readonly storm: boolean };
  readonly anchored: boolean;
  /** Whether there is land at a place east and south of the ship, as it is drawn. */
  readonly dry: (east: number, south: number) => boolean;
}

/** A whale comes up to breathe a few times, rolling forward, and then goes down with its tail in the air. */
const DIVE = 46;
const whaleAt = (t: number): { readonly lift: number; readonly pitch: number; readonly breath: number } => {
  if (t < 30) {
    const s = (t % 10) / 10;
    const up = between(0, 0.18, s) * (1 - between(0.42, 0.7, s));
    return {
      lift: -3.4 + 2.55 * up,
      pitch: 0.16 * (1 - between(0.05, 0.3, s)) - 0.2 * between(0.3, 0.6, s),
      breath: s > 0.12 && s < 0.5 ? (s - 0.12) * 10 : -1,
    };
  }
  const s = (t - 30) / 8;
  if (s > 1) return { lift: -14, pitch: 0, breath: -1 };
  const over = between(0.15, 0.7, s);
  return {
    lift: -3.4 + 2.7 * between(0, 0.15, s) - 4.6 * over - 7 * between(0.72, 1, s),
    pitch: -0.95 * over,
    breath: -1,
  };
};

/** Where everything is at a moment. */
export const gathered = (meeting: Meeting, around: Around): Gathering => {
  const { time, course, wind, anchored, dry } = around;
  const things: Thing[] = [];
  const puffs: Puff[] = [];
  let weed = 0;
  for (const one of meeting.values()) {
    const roll = (n: number) => noise(one.seed + 11, n * 7.3 + 0.5, 0.5);
    const far = one.miles * MILE;
    const placed = (dx: number, dz: number): readonly [number, number, number] => {
      const [x, z] = [
        wrapped(Math.sin(one.bearing * RAD) * far + one.moved[0] + dx),
        wrapped(-Math.cos(one.bearing * RAD) * far + one.moved[1] + dz),
      ];
      // It sinks out of sight rather than vanishing as it goes round.
      const edge = 1 - between(0.86, 1, Math.max(Math.abs(x), Math.abs(z)) / REACH);
      return [x, z, edge * between(0, 1, one.here)];
    };
    if (one.kind === 'weed') weed = Math.max(weed, one.many * one.here);
    if (one.kind === 'ice')
      for (let i = 0; i < one.many + 2; i++) {
        // The last two are small pieces that have fallen off the first.
        const small = i >= one.many;
        const size = small ? 0 : roll(i * 3) ** 0.8;
        const spread = small ? 130 + 60 * i : 500 + 900 * i;
        const way = i === 0 ? 0 : roll(i * 3 + 1) * 360 * RAD;
        const [east, south, here] = placed(
          i === 0 ? 0 : Math.sin(way) * spread,
          i === 0 ? 0 : Math.cos(way) * spread,
        );
        if (here <= 0 || Math.hypot(east, south) < 120 || dry(east, south)) continue;
        things.push({
          model: { kind: 'ice', seed: (one.seed + i) % 8, size: Math.round(size * 3) / 3 },
          east,
          south,
          lift: -6 * (1 - here),
          course: roll(i * 3 + 2) * 360,
          pitch: 0,
          roll: 0,
          size: here * (small ? 0.1 + 0.08 * roll(i * 5) : 0.85 + 0.3 * roll(i * 5)),
          rides: small ? 0.8 : 0.12,
        });
      }
    if (one.kind === 'ship')
      for (let i = 0; i < one.many; i++) {
        const [east, south, here] = placed(roll(i + 20) * 700 * i, (roll(i + 30) - 0.5) * 900 * i);
        if (here <= 0 || Math.hypot(east, south) < 90 || dry(east, south)) continue;
        // Nobody can sail straight into the wind.
        const off = (((one.heading + i * 25 - wind.from) % 360) + 360) % 360;
        const heading = anchored ? wind.from : wind.from + Math.max(75, Math.min(285, off));
        things.push({
          model: {
            kind: 'ship',
            rig: {
              ship: SHIPS[(one.seed + i) % SHIPS.length] ?? 'plain',
              canvas: 'plain',
              wind: anchored ? 0 : Math.round((((wind.from - heading) % 360) + 360) / 15) * 15,
              strength: Math.round(wind.strength * 4) / 4,
              storm: wind.storm,
              anchored,
              people: 5,
              sails: 75,
              hull: 90,
              cargo: 0.5,
              far: true,
            },
          },
          east,
          south,
          lift: -30 * (1 - here),
          course: heading,
          pitch: 0,
          roll: 0,
          size: 1,
          rides: 1,
        });
      }
    if (one.kind === 'whales')
      for (let i = 0; i < one.many; i++) {
        const [east, south, here] = placed((roll(i + 20) - 0.5) * 150 * i, (roll(i + 30) - 0.5) * 150 * i);
        if (here < 0.9 || Math.hypot(east, south) < 45) continue;
        const { lift, pitch, breath } = whaleAt((time + roll(i + 40) * DIVE + i * 3) % DIVE);
        if (lift > -12)
          things.push({
            model: { kind: 'whale' },
            east,
            south,
            lift,
            course: one.heading + i * 12,
            pitch,
            roll: 0,
            size: 0.8 + 0.25 * roll(i + 50),
            rides: 0.9,
          });
        if (breath >= 0) {
          const [s, c] = [Math.sin(one.heading * RAD), Math.cos(one.heading * RAD)];
          puffs.push({
            east: east + s * 4.6 + breath * 0.5,
            south: south - c * 4.6,
            up: 0.6,
            wide: 0.7 + breath * 0.75,
            tall: Math.min(5.2, 1.2 + breath * 5),
            thick: between(0, 0.25, breath) * (1 - between(1, 3.6, breath)),
          });
        }
      }
    if (one.kind === 'dolphins' && !wind.storm)
      for (let i = 0; i < one.many + 2; i++) {
        // They play at the bow, each in its own time.
        const side = i % 2 === 0 ? 1 : -1;
        const beat = 3.1 + 1.2 * roll(i);
        const t = (time + roll(i + 9) * beat * 4) % beat;
        const AIRBORNE = 1.15;
        if (t > AIRBORNE || one.here < 0.9) continue;
        const ahead = 1 + 15 * roll(i + 20) + 4 * Math.sin(time * 0.13 + i) + (t - AIRBORNE / 2) * 1.5;
        const aside = side * (5.5 + 8 * roll(i + 30));
        const [s, c] = [Math.sin(course * RAD), Math.cos(course * RAD)];
        const [east, south] = [s * ahead + c * aside, -c * ahead + s * aside];
        const share = t / AIRBORNE;
        const high = 0.75 + 0.6 * roll(i + 40);
        things.push({
          model: { kind: 'dolphin' },
          east,
          south,
          lift: -0.5 + high * 4 * share * (1 - share),
          course,
          pitch: 0.75 * (1 - 2 * share),
          roll: 0.15 * side,
          size: 1,
          rides: 1,
        });
        if (share < 0.25 || share > 0.8)
          puffs.push({
            east,
            south,
            up: 0,
            wide: 0.7,
            tall: 0.55,
            thick: 0.55 * (share > 0.8 ? between(0.8, 0.95, share) : 1 - between(0, 0.25, share)),
          });
      }
    if (one.kind === 'birds')
      for (let i = 0; i < one.many; i++) {
        // Alone on the ocean it is a small dark petrel, close to the water. Near land, gulls wheel round the masts.
        const small = one.many <= 3 && one.seed % 2 === 0;
        const wide = (small ? 20 : 15) + 26 * roll(i);
        const speed = (small ? 7 : 8.5) * (i % 2 === 0 ? 1 : -1);
        const a = (time * speed) / wide + roll(i + 9) * 6.28;
        const centre = [14 * Math.sin(time * 0.05 + i * 2), 14 * Math.cos(time * 0.043 + i)] as const;
        const glides = noise(one.seed + i, time * 0.35, 3) > 0.45;
        const sway = Math.sin(time * 0.31 + i * 1.9);
        const lift = (small ? 1.6 + sway : 11 + 13 * roll(i + 20) + 3.5 * sway) + 60 * (1 - one.here);
        things.push({
          model: { kind: small ? 'petrel' : 'gull' },
          east: centre[0] + Math.sin(a) * wide,
          south: centre[1] - Math.cos(a) * wide,
          lift,
          course: a / RAD + (speed > 0 ? 90 : -90),
          pitch: 0.05 * Math.cos(time * 0.31 + i * 1.9),
          roll: Math.sign(speed) * Math.min(0.7, speed ** 2 / (wide * 9.8)) * 1.3,
          size: 1,
          flap: [small ? 30 : 17, glides ? 0.05 : small ? 0.5 : 0.42, i * 2.1],
          rides: small ? 1 : 0,
        });
      }
  }
  return { things, puffs, weed };
};

/** Tells whether land is drawn at a place, so that nothing floats over a beach. */
export const dryBy =
  (metres: Float32Array, spokeAndRing: (east: number, south: number) => readonly [number, number]) =>
  (east: number, south: number): boolean => {
    const [spoke, ring] = spokeAndRing(east, south);
    const from = Math.max(0, Math.round(ring) - 2);
    for (let r = from; r <= Math.min(RINGS - 1, Math.round(ring) + 2); r++)
      for (let s = -4; s <= 4; s++)
        if ((metres[r * SPOKES + ((Math.round(spoke) + s + SPOKES * 2) % SPOKES)] as number) > -2)
          return true;
    return false;
  };
