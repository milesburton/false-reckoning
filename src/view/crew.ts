import { mix } from './shape.ts';

/** Three rows of four: how a bone is turned and moved from where it was when the man stood with his arms out. */
export type Bone = readonly number[];
/**
 * The bones of src/assets/models/man.bin, in order, with the one each hangs from, and where it turns: metres forward, up
 * and to the right.
 */
const BONES = [
  { on: -1, at: [0, 0.866, 0] },
  { on: 0, at: [0, 0.987, 0] },
  { on: 1, at: [0, 1.155, 0] },
  { on: 2, at: [0, 1.42, 0] },
  { on: 2, at: [0, 1.384, 0.197] },
  { on: 4, at: [0, 1.384, 0.465] },
  { on: 5, at: [0, 1.384, 0.669] },
  { on: 2, at: [0, 1.384, -0.197] },
  { on: 7, at: [0, 1.384, -0.465] },
  { on: 8, at: [0, 1.384, -0.669] },
  { on: 0, at: [0, 0.842, 0.082] },
  { on: 10, at: [0, 0.465, 0.082] },
  { on: 11, at: [0, 0.094, 0.082] },
  { on: 0, at: [0, 0.842, -0.082] },
  { on: 13, at: [0, 0.465, -0.082] },
  { on: 14, at: [0, 0.094, -0.082] },
] as const;
export const BONE_COUNT = BONES.length;
const RAD = Math.PI / 180;

type Turn = readonly number[];
const LEVEL: Turn = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const then = (a: Turn, b: Turn): Turn =>
  Array.from({ length: 9 }, (_, i) => {
    const [row, col] = [Math.floor(i / 3), i % 3];
    return [0, 1, 2].reduce((sum, k) => sum + (a[row * 3 + k] as number) * (b[k * 3 + col] as number), 0);
  });
/** Turns about the line to the right, upwards and forward. Degrees. A leg swings forward and a back leans back. */
const bent = (d: number): Turn => {
  const [s, c] = [Math.sin(d * RAD), Math.cos(d * RAD)];
  return [c, -s, 0, s, c, 0, 0, 0, 1];
};
const twisted = (d: number): Turn => {
  const [s, c] = [Math.sin(d * RAD), Math.cos(d * RAD)];
  return [c, 0, s, 0, 1, 0, -s, 0, c];
};
const tipped = (d: number): Turn => {
  const [s, c] = [Math.sin(d * RAD), Math.cos(d * RAD)];
  return [1, 0, 0, 0, c, -s, 0, s, c];
};

/** How somebody holds themselves, in degrees. The right side comes first. */
interface Posture {
  /** Metres the hips are lowered. */
  readonly low?: number;
  /** How far forward the hips, the back and the chest each lean. */
  readonly lean?: readonly [number, number, number];
  readonly turn?: number;
  /** The head, up and to the right. */
  readonly look?: readonly [number, number];
  /** Each arm: swung forward, held out from the side, and bent at the elbow. */
  readonly arms: readonly [readonly [number, number, number], readonly [number, number, number]];
  /** Each leg: swung forward and bent at the knee. */
  readonly legs: readonly [readonly [number, number], readonly [number, number]];
}
/** Works out every bone from a posture, from the hips outwards. */
export const bonesFor = (posture: Posture): readonly Bone[] => {
  const { low = 0, lean = [0, 0, 0], turn = 0, look = [0, 0], arms, legs } = posture;
  const arm = ([swing, out]: readonly [number, number, number], side: 1 | -1): Turn =>
    then(bent(swing), tipped(side * (84 - out)));
  const turns: Turn[] = [
    bent(-lean[0]),
    bent(-lean[1]),
    then(twisted(turn), bent(-lean[2])),
    then(twisted(-look[1]), bent(look[0])),
    arm(arms[0], 1),
    twisted(arms[0][2]),
    LEVEL,
    arm(arms[1], -1),
    twisted(-arms[1][2]),
    LEVEL,
    bent(legs[0][0]),
    bent(-legs[0][1]),
    bent(legs[0][1] * 0.5 - legs[0][0] * 0.5),
    bent(legs[1][0]),
    bent(-legs[1][1]),
    bent(legs[1][1] * 0.5 - legs[1][0] * 0.5),
  ];
  const all: { readonly turn: Turn; readonly at: readonly [number, number, number] }[] = [];
  return BONES.map(({ on, at }, i) => {
    const up = all[on];
    const own = up ? then(up.turn, turns[i] as Turn) : (turns[i] as Turn);
    const from: readonly number[] = (BONES as readonly { readonly at: readonly number[] }[])[on]?.at ?? [
      0, 0, 0,
    ];
    const gap = at.map((n, k) => n - (from[k] as number));
    const spot = up
      ? ([0, 1, 2].map(
          (r) =>
            (up.at[r] as number) +
            [0, 1, 2].reduce((s, k) => s + (up.turn[r * 3 + k] as number) * (gap[k] as number), 0),
        ) as [number, number, number])
      : ([at[0], at[1] - low, at[2]] as const);
    all.push({ turn: own, at: spot });
    return [0, 1, 2].flatMap((r) => {
      const row = own.slice(r * 3, r * 3 + 3);
      return [...row, (spot[r] as number) - row.reduce((s, n, k) => s + n * (at[k] as number), 0)];
    });
  });
};
/** Where something in the right hand is. */
export const handOf = (bones: readonly Bone[]): readonly [number, number, number] => {
  const hand = bones[6] as Bone;
  const held = [0, 1.37, 0.76, 1];
  return [0, 1, 2].map((r) => held.reduce((s, n, k) => s + n * (hand[r * 4 + k] as number), 0)) as [
    number,
    number,
    number,
  ];
};

export type Task = 'walk' | 'scrub' | 'haul' | 'steer' | 'watch' | 'stand';
const wave = (t: number): number => Math.sin(t);
/** `beat` is seconds, or for a walk the metres walked. */
export const postureFor = (task: Task, beat: number): Posture => {
  const breath = wave(beat * 1.6);
  if (task === 'walk') {
    const p = (beat / 1.3) * 2 * Math.PI;
    const leg = (q: number): readonly [number, number] => [
      26 * wave(q) + 3,
      8 + 46 * Math.max(0, wave(q + 1.9)) ** 1.5,
    ];
    return {
      low: 0.018 + 0.02 * Math.abs(wave(p)),
      lean: [3, 1, 2],
      turn: 6 * wave(p),
      arms: [
        [-22 * wave(p), 6, 22 + 8 * wave(p)],
        [22 * wave(p), 6, 22 - 8 * wave(p)],
      ],
      legs: [leg(p), leg(p + Math.PI)],
    };
  }
  if (task === 'scrub') {
    // On hands and knees, with the brush pushed out and drawn back.
    const push = wave(beat * 5.2);
    return {
      low: 0.43 + 0.012 * push,
      lean: [52 + 3 * push, 12, 12],
      turn: 7 * push,
      look: [34, 4 * wave(beat * 0.4)],
      arms: [
        [84 + 17 * push, 4, 10 - 8 * push],
        [70, 12, 6],
      ],
      legs: [
        [50 + 3 * push, 86],
        [56 + 3 * push, 92],
      ],
    };
  }
  if (task === 'haul') {
    const pull = wave(beat * 2.1);
    return {
      low: 0.07 + 0.05 * pull,
      lean: [-4 + 9 * pull, 2, 4 * pull],
      look: [22, 0],
      arms: [
        [112 - 38 * pull, 4, 32 + 30 * pull],
        [132 + 30 * pull, 4, 24 - 18 * pull],
      ],
      legs: [
        [24, 30 + 12 * pull],
        [-12, 14 + 8 * pull],
      ],
    };
  }
  if (task === 'steer') {
    const push = wave(beat * 0.7);
    return {
      low: 0.03,
      lean: [4, 2, 3],
      turn: 10 * push,
      look: [2, 14 * wave(beat * 0.23)],
      arms: [
        [34 + 8 * push, 8, 42],
        [22 - 6 * push, 8, 50],
      ],
      legs: [
        [12, 14],
        [-8, 10],
      ],
    };
  }
  if (task === 'watch') {
    // A hand goes up to shade the eyes now and then.
    const shade = Math.max(0, Math.min(1, 3 * wave(beat * 0.5) - 0.6));
    return {
      low: 0.01,
      look: [3, 38 * wave(beat * 0.21)],
      arms: [
        [mix(4, 74, shade), mix(6, 34, shade), mix(12, 118, shade)],
        [30, 10, 72],
      ],
      legs: [
        [4, 4],
        [-4, 4],
      ],
    };
  }
  return {
    low: 0.008 + 0.004 * breath,
    lean: [1, 1, 1 + breath],
    look: [2, 24 * wave(beat * 0.17)],
    arms: [
      [3 + 2 * breath, 7, 14],
      [-2, 7, 18],
    ],
    legs: [
      [3, 4],
      [-3, 5],
    ],
  };
};

export interface Hand {
  /** Metres forward, up and to starboard on the ship, and the way they face, clockwise from the bow. */
  readonly spot: readonly [number, number, number];
  readonly facing: number;
  readonly task: Task;
  readonly beat: number;
}
/** Somebody's strip of deck, from one end to the other. */
export type Walk = readonly number[];
const STROLL = 0.85;

/** Sorts strips of deck so that the first is for steering and the second for the lookout. */
export const postsOn = (walks: readonly Walk[]): readonly Walk[] => {
  const middle = (w: Walk) => ((w[0] as number) + (w[3] as number)) / 2;
  const order = [...walks].sort((a, b) => middle(a) - middle(b));
  const [helm, bow] = [order[0], order.at(-1)];
  return helm && bow && helm !== bow ? [helm, bow, ...walks.filter((w) => w !== helm && w !== bow)] : walks;
};

/** What somebody is doing at a moment: work at one end, a walk, work at the other end, and a walk back. */
export const handAt = (
  walk: Walk,
  who: number,
  time: number,
  { storm, anchored }: { readonly storm: boolean; readonly anchored: boolean },
): Hand => {
  const [x0, y0, z0, x1, y1, z1] = walk as [number, number, number, number, number, number];
  const ends = [
    [x0, y0, z0],
    [x1, y1, z1],
  ] as const;
  if (who === 0 && !anchored) return { spot: ends[0], facing: 0, task: 'steer', beat: time };
  if (who === 1) {
    const ahead = x0 > x1 ? ends[0] : ends[1];
    return { spot: ahead, facing: 20 * Math.sin(time * 0.05), task: 'watch', beat: time };
  }
  const long = Math.hypot(x1 - x0, z1 - z0);
  const walking = long / STROLL;
  const working = 11 + ((who * 7) % 9);
  const round = 2 * (walking + working);
  const t = (time + who * 9.7) % round;
  const back = t > round / 2;
  const s = back ? t - round / 2 : t;
  const [from, to] = back ? [ends[1], ends[0]] : [ends[0], ends[1]];
  const way = long < 0.1 ? who * 77 : (Math.atan2(to[2] - from[2], to[0] - from[0]) / RAD + 360) % 360;
  // In a storm nobody scrubs, and everybody has a rope to haul.
  const work: Task = storm
    ? 'haul'
    : who % 3 === 2
      ? 'scrub'
      : who % 3 === 0
        ? anchored
          ? 'stand'
          : 'haul'
        : 'stand';
  if (long >= 0.1 && s > working) {
    const share = Math.min(1, (s - working) / walking);
    return {
      spot: [mix(from[0], to[0], share), mix(from[1], to[1], share), mix(from[2], to[2], share)],
      facing: way,
      task: 'walk',
      beat: share * long,
    };
  }
  // A scrubber shuffles along a little as the planks come clean.
  const along = work === 'scrub' ? Math.min(0.5, long * 0.25) * (s / working) : 0;
  const [dx, dz] = long < 0.1 ? [0, 0] : [(to[0] - from[0]) / long, (to[2] - from[2]) / long];
  return {
    spot: [from[0] + dx * along, from[1], from[2] + dz * along],
    facing:
      work === 'scrub' ? way : work === 'haul' ? (from[2] > 0 ? 90 : 270) : way + 60 * Math.sin(who * 5),
    task: work,
    beat: time + who * 1.7,
  };
};

type Dye = readonly [number, number, number];
const SKINS: readonly Dye[] = [
  [1.5, 1.35, 1.25],
  [1, 1, 1],
  [1.75, 1.65, 1.6],
  [1.25, 1.15, 1.05],
  [0.72, 0.66, 0.62],
];
const SHIRTS: readonly Dye[] = [
  [0.62, 0.55, 0.42],
  [0.5, 0.46, 0.38],
  [0.24, 0.27, 0.33],
  [0.66, 0.62, 0.52],
  [0.42, 0.31, 0.19],
];
const TROUSERS: readonly Dye[] = [
  [0.24, 0.19, 0.13],
  [0.15, 0.17, 0.2],
  [0.38, 0.33, 0.24],
];
const JERKINS: readonly Dye[] = [
  [0.19, 0.12, 0.07],
  [0.24, 0.07, 0.045],
  [0.12, 0.14, 0.09],
  [0.1, 0.11, 0.14],
  [0.3, 0.22, 0.12],
  [0.15, 0.09, 0.06],
];
const CAPS: readonly Dye[] = [
  [0.34, 0.05, 0.035],
  [0.07, 0.08, 0.11],
  [0.22, 0.16, 0.09],
];
const from = (dyes: readonly Dye[], i: number): Dye => dyes[i % dyes.length] as Dye;
/** What one sailor wears: skin, shirt, trousers, jerkin and cap, as they are numbered in the model. */
export const clothesOf = (who: number): readonly number[] => [
  ...from(SKINS, who * 3 + 1),
  ...from(SHIRTS, who * 2),
  ...from(TROUSERS, who),
  ...from(JERKINS, who * 5 + 1),
  ...from(CAPS, who * 2),
];
