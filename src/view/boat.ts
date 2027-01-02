import type { ShipId } from '../content/ships.ts';
import { turn } from '../sim/sphere.ts';
import { BUILDS, type Build, type Lateen, type Mast, type Square } from './builds.ts';
import {
  CLOTH,
  clamped,
  type Mesh,
  mix,
  PLANKS,
  ROPE,
  type Shade,
  type Spot,
  STRAKES,
  type Workshop,
  workshop,
} from './shape.ts';

export interface Rig {
  readonly ship: ShipId;
  readonly canvas: 'easy' | 'plain' | 'press';
  /** Degrees from the bow to where the wind comes from, clockwise. */
  readonly wind: number;
  /** 0 to 1. */
  readonly strength: number;
  readonly storm: boolean;
  readonly anchored: boolean;
  readonly people: number;
  /** How sound the sails and the hull are, from 0 to 100. */
  readonly sails: number;
  readonly hull: number;
  /** How full the hold is, from 0 to 1. What will not fit below stands on deck. */
  readonly cargo: number;
  /** Another ship, never seen close to. */
  readonly far?: boolean;
}

const DECK: Shade = [0.46, 0.35, 0.22];
const SPAR: Shade = [0.4, 0.26, 0.13];
const NEW_WOOD: Shade = [0.5, 0.36, 0.2];
export const CANVAS: Shade = [0.8, 0.74, 0.6];
/** Spare canvas, a little browner or greyer than the sail. */
const PATCHES: readonly Shade[] = [
  [0.72, 0.64, 0.49],
  [0.7, 0.66, 0.55],
  [0.77, 0.69, 0.53],
];
const SKIN: Shade = [0.5, 0.31, 0.2];
const CLOTHES: readonly Shade[] = [
  [0.36, 0.12, 0.08],
  [0.16, 0.2, 0.3],
  [0.45, 0.38, 0.26],
  [0.2, 0.25, 0.14],
  [0.3, 0.24, 0.18],
];
const RAD = Math.PI / 180;
/** Metres above the water. */
const TAR_LINE = 0.45;
/** Spreads things about without pattern, and always the same way. */
const scattered = (i: number, step: number): number => (i * step + 0.37) % 1;

/** Half her width at the rail. The water shader works out the same shape, to keep the sea off her deck. */
export const halfBeam = ({ beam, bluff, stern }: Build, along: number): number =>
  along > 0.1
    ? beam * Math.sqrt(Math.max(0, 1 - ((Math.min(1, along) - 0.1) / 0.9) ** bluff))
    : beam * (1 - (1 - stern) * clamped((-along - 0.2) / 0.8) ** 2);
const railAt = ({ rail, sheer }: Build, along: number): number =>
  rail + (along > 0 ? sheer.bow : sheer.stern) * along * along;
const lean = ({ rake }: Build, along: number, share: number): number =>
  along > 0 ? rake * along ** 3 * share : -0.5 * share * along ** 2;
/** The height of the highest deck at a place along the hull. */
export const deckAt = ({ aft, poop, fore, waist }: Build, along: number): number =>
  poop && along < poop.from
    ? poop.deck
    : along < aft.from
      ? aft.deck
      : fore && along > fore.from
        ? fore.deck
        : waist;

const buildHull = (build: Build, { sheet, pole, box }: Workshop, rig: Rig): void => {
  const { half, keel, wood, tar, waist, aft, poop, fore } = build;
  const shellAt = (along: number, up: number, side: number): Spot => {
    const fine = mix(0.42, 1.5, Math.abs(along) ** 2.5);
    const round = Math.sin((clamped(up) * Math.PI) / 2) ** fine * (1 - 0.07 * clamped((up - 0.6) / 0.4) ** 2);
    return [
      along * half + lean(build, along, up),
      mix(keel + 0.8 * Math.abs(along) ** 4, railAt(build, along), up),
      halfBeam(build, along) * round * side,
    ];
  };
  for (const side of [-1, 1]) {
    // Tarred below, and bare above, with the join along the waterline.
    const join = (along: number): number => {
      const foot = shellAt(along, 0, 1)[1];
      return (TAR_LINE - foot) / (railAt(build, along) - foot);
    };
    for (const above of [false, true]) {
      const up = (u: number, v: number): number => (above ? mix(join(u * 2 - 1), 1, v) : join(u * 2 - 1) * v);
      sheet(
        90,
        14,
        (u, v) => shellAt(u * 2 - 1, up(u, v), side),
        above ? wood : tar,
        STRAKES,
        (u, v) => [up(u, v) * 15, u * half * 2],
      );
    }
    // Heavy strakes that stand proud of the planking.
    for (const up of [0.66, 0.81, 0.985])
      sheet(
        70,
        2,
        (u, v) => {
          const [x, y, z] = shellAt(u * 1.995 - 0.997, up + (v - 0.5) * 0.045, side);
          return [x, y, z + side * (0.09 + 0.05 * Math.sin(v * Math.PI))];
        },
        tar,
      );
  }
  // Boards nailed over old wounds have gone grey like the rest. New ones have not.
  const wounds = Math.round(clamped((94 - rig.hull) / 8, 0, 9));
  for (let i = 0; i < build.patches + wounds; i++) {
    const old = i < build.patches;
    const [along, up] = [-0.82 + 1.5 * scattered(i, 0.618), 0.62 + 0.26 * scattered(i, 0.414)];
    const side = i % 2 === 0 ? 1 : -1;
    const [wide, high] = [0.05 + 0.04 * scattered(i, 0.73), 0.05 + 0.03 * scattered(i, 0.29)];
    const shade: Shade = old ? [wood[0] * 1.45, wood[1] * 1.4, wood[2] * 1.35] : NEW_WOOD;
    sheet(
      6,
      3,
      (u, v) => {
        const [x, y, z] = shellAt(along + (u - 0.5) * wide * 2, up + (v - 0.5) * high * 2, side);
        return [x, y, z + side * 0.06];
      },
      shade,
      STRAKES,
      (u, v) => [v * 3, u * 4],
    );
  }

  const highest = Math.max(railAt(build, -1), (poop ?? aft).deck + 0.25);
  sheet(
    10,
    10,
    (u, v) => {
      const above = (v - 0.7) / 0.3;
      const [x, y, z] = shellAt(-1, Math.min(1, v / 0.7), 1);
      return [x, above > 0 ? mix(y, highest, above) : y, z * (u * 2 - 1)];
    },
    wood,
    STRAKES,
    (_, v) => [v * 18, 0],
  );

  const deck = (from: number, to: number, y: number): void =>
    sheet(
      30,
      8,
      (u, v) => {
        // As wide as the hull is at that height, which near the bow is much less than at the rail.
        const along = mix(from, to, u);
        const foot = shellAt(along, 0, 1)[1];
        const [x, , edge] = shellAt(along, clamped((y - foot) / (railAt(build, along) - foot)), 1);
        return [x, y + 0.1 * (1 - (v * 2 - 1) ** 2), edge * 0.98 * (v * 2 - 1)];
      },
      DECK,
      PLANKS,
      (u, v) => [v * build.beam * 7, u * (to - from) * half],
    );
  /** The raised works at each end, with a rail round the top. */
  const castle = (from: number, to: number, floor: number, base: (along: number) => number): void => {
    const top = floor + 0.2;
    for (const side of [-1, 1]) {
      const wall = (along: number, y: number): Spot => [
        along * half + lean(build, along, 1),
        y,
        halfBeam(build, along) * 0.95 * side,
      ];
      sheet(
        36,
        4,
        (u, v) => {
          const along = mix(from, to, u);
          return wall(along, mix(base(along), Math.max(base(along), top), v));
        },
        wood,
        STRAKES,
        (u, v) => [v * 6, u * 9],
      );
      const end = Math.min(to, 0.97);
      const posts = Math.max(3, Math.round((end - from) * half * 1.4));
      const post = (i: number, y: number): Spot => {
        const along = mix(from, end, i / posts);
        return wall(along, Math.max(top, railAt(build, along)) + y);
      };
      for (let i = 0; i <= posts; i++) {
        pole(post(i, -0.1), post(i, 0.75), 0.05, 0.05, wood, 5);
        if (i > 0) pole(post(i - 1, 0.75), post(i, 0.75), 0.07, 0.07, tar, 5);
      }
    }
  };
  const bulkhead = (along: number, low: number, top: number): void => {
    const side = halfBeam(build, along) * 0.95;
    sheet(
      12,
      1,
      (u, v) => [along * half, mix(low, top, v), side * (u * 2 - 1)],
      (u) => (Math.abs(u - 0.5) < 0.12 ? tar : wood),
      STRAKES,
      (u) => [u * 16, 0],
    );
    pole([along * half, top, -side], [along * half, top, side], 0.08, 0.08, tar, 6);
  };
  const onRail = (along: number): number => railAt(build, along) - 0.1;
  deck(aft.from, fore?.from ?? 0.97, waist);
  deck(poop?.from ?? -1, aft.from, aft.deck);
  castle(poop?.from ?? -1, aft.from, aft.deck, onRail);
  bulkhead(aft.from, waist, aft.deck + 0.1);
  if (poop) {
    deck(-1, poop.from, poop.deck);
    castle(-1, poop.from, poop.deck, onRail);
    bulkhead(poop.from, aft.deck, poop.deck + 0.1);
  }
  if (fore) {
    deck(fore.from, 0.985, fore.deck);
    castle(fore.from, 0.985, fore.deck, onRail);
    bulkhead(fore.from, waist, fore.deck + 0.1);
  }
  const climb = aft.deck - waist;
  for (let i = 0; i < 6; i++)
    box(
      [aft.from * half + 0.25 + i * 0.24, waist, halfBeam(build, aft.from) * 0.62],
      [0.12, climb * (0.85 - i * 0.14), 0.38],
      DECK,
    );
  // The rudder hangs on the sternpost, broad below the water and narrow where it meets the tiller.
  const head = railAt(build, -1) * 0.82;
  const hinge = (y: number): number => {
    const foot = shellAt(-1, 0, 1)[1];
    return -half + lean(build, -1, clamped((y - foot) / (railAt(build, -1) - foot))) - 0.05;
  };
  const broad = (y: number): number => mix(1.15, 0.24, clamped((y - keel) / (head * 0.8 - keel)) ** 0.8);
  for (const side of [-1, 1])
    sheet(
      6,
      12,
      (u, v) => {
        const y = mix(keel + 0.35, head, v);
        return [hinge(y) - u * broad(y), y, side * 0.1 * (1 - 0.75 * u) * (u < 1 ? 1 : 0)];
      },
      (_, v) => (v < 0.5 ? tar : wood),
      STRAKES,
      (u, v) => [u * 4, v * (head - keel)],
    );
  for (const share of [0.3, 0.55, 0.8]) {
    const y = mix(keel, head, share);
    for (const side of [-1, 1])
      pole(
        [hinge(y) + 0.25, y, side * 0.13],
        [hinge(y) - broad(y) * 0.8, y, side * 0.06],
        0.045,
        0.03,
        ROPE,
        5,
      );
  }
  pole([hinge(head), head - 0.05, 0], [-half + 1.9, aft.deck + 1.05, 0], 0.07, 0.05, SPAR, 6);
};

/** The hatch, the ship's boat, and casks that will not fit below. */
const stow = (build: Build, { sheet, pole, box }: Workshop, rig: Rig, main: number): void => {
  const { waist, half, aft, wood } = build;
  box([main - 1.5, waist, 0], [0.65, 0.3, 0.7], wood);
  for (const side of [-1, 1])
    sheet(
      16,
      6,
      (u, v) => {
        const wide = 0.75 * Math.sqrt(Math.max(0, 1 - Math.abs(u * 2 - 1) ** 2.6));
        return [
          main + 1 + u * 2.6,
          waist + 0.25 + 0.65 * v ** 1.6 + 0.12 * (u * 2 - 1) ** 2,
          side * (wide * v ** 0.5),
        ];
      },
      SPAR,
      STRAKES,
      (_, v) => [v * 6, 0],
    );
  const start = aft.from * half + 2.1;
  for (let i = 0; i < Math.round(clamped(rig.cargo) * 8); i++) {
    const x = start + Math.floor(i / 2) * 0.85;
    const z = (i % 2 === 0 ? 1 : -1) * (halfBeam(build, x / half) * 0.86 - 0.42);
    const cask = (y: number): Spot => [x, waist + y, z];
    pole(cask(0), cask(0.45), 0.29, 0.36, SPAR, 10);
    pole(cask(0.45), cask(0.9), 0.36, 0.29, SPAR, 10);
    pole(cask(0.9), cask(0.91), 0.29, 0.01, DECK, 10);
    for (const y of [0.15, 0.72]) pole(cask(y), cask(y + 0.06), 0.355, 0.355, ROPE, 10);
  }
};

const topOf = (x: number, top: number): number => x - (top - 2) * 0.015;

const buildRig = (build: Build, { sheet, pole, rope }: Workshop, rig: Rig): void => {
  const { half, masts } = build;
  // Which way the yards are swung to catch the wind.
  const from = turn(rig.wind + 180) - 180;
  const lee = -Math.sign(from || 1);
  const brace = rig.anchored ? 0 : lee * clamped((180 - Math.abs(from)) * 0.5, 0, 55) * RAD;
  const full = rig.anchored || Math.abs(from) < 50 ? 0.25 : 0.35 + 1.9 * Math.min(1, rig.strength * 1.25);
  const worn = 1 - clamped(rig.sails / 100);
  const mended = Math.round(build.patches / 2 + worn * 7);
  const shortened = rig.canvas === 'easy' || rig.storm;
  const cloth = (u: number, v: number): Shade => {
    const stain = 1 - 0.5 * worn * (0.5 + 0.5 * Math.sin(u * 17 + Math.sin(v * 11) * 3));
    return [CANVAS[0] * stain, CANVAS[1] * stain, CANVAS[2] * stain * (1 - 0.1 * worn)];
  };
  /** Squares of other canvas sewn over the tears, on both faces. */
  const sew = (sail: (u: number, v: number, off: number) => Spot, size: number, salt: number): void => {
    for (let i = 0; i < mended; i++) {
      const [u0, v0] = [0.1 + 0.68 * scattered(i + salt, 0.618), 0.14 + 0.6 * scattered(i + salt, 0.414)];
      const [wide, high] = [(0.5 + 0.4 * scattered(i, 0.73)) / size, (0.5 + 0.4 * scattered(i, 0.29)) / size];
      const shade = PATCHES[(i + salt) % PATCHES.length] as Shade;
      for (const off of [-0.02, 0.02])
        sheet(
          4,
          4,
          (u, v) => sail(u0 + u * wide, v0 + v * high, off),
          shade,
          CLOTH,
          (u, v) => [u0 * 9 + u * 0.42 + 0.04, v0 * 9 + v * 0.8],
        );
    }
  };

  interface Hung extends Omit<Square, 'kind'> {
    /** What the yard hangs from, and where its ropes come down. */
    readonly x: number;
    readonly set: boolean;
    readonly salt: number;
    readonly led: boolean;
  }
  const square = ({ x, yard, foot, above, below, set, salt, led }: Hung): void => {
    const [nx, nz] = [Math.cos(brace), Math.sin(brace)];
    const end = (u: number, y: number, ahead = 0): Spot => [
      x + nx * (0.3 + ahead) - nz * u,
      y,
      nz * (0.3 + ahead) + nx * u,
    ];
    const thick = 0.07 + above * 0.016;
    pole(end(0, yard), end(above * 1.1, yard), thick, thick * 0.45, SPAR);
    pole(end(0, yard), end(-above * 1.1, yard), thick, thick * 0.45, SPAR);
    if (!set) {
      for (const way of [-1, 1])
        pole(end(0, yard - 0.2), end(way * above, yard - 0.16), 0.1 + above * 0.04, 0.11, CANVAS);
      return;
    }
    const sail = (u: number, v: number, off = 0): Spot => {
      const across = u * 2 - 1;
      const belly =
        full * Math.sin(Math.PI * Math.min(1, v * 0.86 + 0.02)) ** 0.8 * (1 - 0.75 * across * across);
      const arch = (yard - foot) * 0.08 * (1 - across * across) * v ** 4;
      return end(
        across * mix(above, below, v),
        mix(yard - 0.1, foot, v) + arch,
        belly * (above / 5.5) + 0.05 + off,
      );
    };
    sheet(24, 20, sail, cloth, CLOTH, (u, v) => [u * above * 2.4, v * (yard - foot)]);
    sew(sail, above * 1.8, salt);
    if (!led) return;
    // Ropes that hold the lower corners.
    for (const way of [-1, 1]) {
      const side = (at: number): Spot => {
        const along = clamped(at / half, -0.95, 0.95);
        return [along * half, railAt(build, along), way * halfBeam(build, along) * 0.95];
      };
      rope(end(way * below, foot, 0.05), side(x + 3.2), 0.025);
      rope(end(way * below, foot, 0.05), side(x - 4), 0.025);
      rope(end(way * above * 1.05, yard), [x, yard + 2, 0], 0.025);
    }
  };
  const lateen = (mast: Mast, sail: Lateen, set: boolean, size: number, salt: number): void => {
    // The yard hangs to leeward, and its after end swings out as the wind comes from behind.
    const out = rig.anchored ? 0 : clamped((Math.abs(from) - 40) / 120) * sail.swing * RAD;
    const hung = ([ahead, y]: readonly [number, number], belly = 0): Spot => {
      const [dx, dz] = [ahead * size, 0.25 + belly];
      return [
        topOf(mast.at, y) + dx * Math.cos(out) + dz * Math.sin(out),
        mix(sail.clew[1], y, size),
        lee * (dz * Math.cos(out) - dx * Math.sin(out)),
      ];
    };
    const { low, peak, clew } = sail;
    const long = Math.hypot(peak[0] - low[0], peak[1] - low[1]) * size;
    const middle: readonly [number, number] = [mix(low[0], peak[0], 0.45), mix(low[1], peak[1], 0.45)];
    const thick = 0.05 + long * 0.006;
    pole(hung(middle), hung(low), thick, thick * 0.7, SPAR);
    pole(hung(middle), hung(peak), thick, thick * 0.35, SPAR);
    if (!set) {
      const under = ([x, y]: readonly [number, number], drop: number) => hung([x, y - drop]);
      pole(under(middle, 0.2), under(low, 0.15), 0.07 + long * 0.011, 0.08, CANVAS);
      pole(under(middle, 0.2), under(peak, 0.35), 0.07 + long * 0.011, 0.07, CANVAS);
      return;
    }
    const spread = (u: number, v: number, off = 0): Spot => {
      const head = [mix(low[0], peak[0], u), mix(low[1], peak[1], u)] as const;
      const belly =
        full * long * 0.055 * Math.sin(Math.PI * v) * Math.sin(Math.PI * Math.min(1, u * 0.9 + 0.1));
      return hung([mix(head[0], clew[0], v), mix(head[1], clew[1], v) - 0.08], belly + off);
    };
    sheet(18, 18, spread, cloth, CLOTH, (u, v) => [u * long, v * long * 0.6]);
    sew(spread, long * 0.8, salt);
    const aft = clamped((mast.at + clew[0] - 1.5) / half, -0.98, 0.98);
    rope(hung(clew), [aft * half, railAt(build, aft) + 0.2, 0], 0.025);
  };
  const shrouds = ({ at, lines }: Mast, top: number): void => {
    for (const side of [-1, 1]) {
      const foot = (i: number): Spot => {
        const x = at - 0.3 - i * 0.5;
        const along = clamped(x / half, -0.97, 0.97);
        const rail = Math.max(railAt(build, along), deckAt(build, along) + 0.2);
        return [x, rail, side * (halfBeam(build, along) * 0.97 + 0.08)];
      };
      const head: Spot = [topOf(at, top), top, 0];
      for (let i = 0; i < lines; i++) rope(foot(i), head, 0.028);
      for (let up = 1; up < 14; up++) {
        const on = (i: number): Spot => {
          const f = foot(i);
          return [mix(f[0], head[0], up / 15), mix(f[1], head[1], up / 15), mix(f[2], head[2], up / 15)];
        };
        rope(on(0), on(lines - 1), 0.014);
      }
    }
  };

  const square0 = masts.findIndex((m) => m.sail.kind === 'square');
  const mainmast = mainOf(build);
  const sprit = build.bowsprit;
  const bow = Math.max(deckAt(build, 0.9), railAt(build, 0.9) - 0.3) + 0.3;
  const butt: Spot = [half * 0.82, bow, 0];
  const stem: Spot = [half * 0.96 + lean(build, 1, 1), railAt(build, 1), 0];
  const nose: Spot = sprit ? [sprit.to[0], sprit.to[1], 0] : stem;
  if (sprit) pole(butt, nose, 0.19, 0.08, SPAR);
  for (const [i, mast] of masts.entries()) {
    const { at, top, thick, sail, topsail } = mast;
    pole([at, build.waist - 1, 0], [topOf(at, top), top, 0], thick, thick * 0.5, SPAR, 12);
    const head = sail.kind === 'square' ? Math.min(top - 0.4, sail.yard + 1.1) : top - 0.3;
    shrouds(mast, head);
    // A stay from each masthead to whatever stands ahead of it.
    const next = masts[i - 1];
    const ahead: Spot = next ? [next.at - 0.3, deckAt(build, next.at / half) + 0.6, 0] : nose;
    rope([topOf(at, head), head, 0], ahead, 0.035);
    if (sail.kind === 'square') {
      // In a storm under easy sail only the foresail is left, to keep her before the wind.
      const struck = rig.storm && rig.canvas === 'easy' && i !== square0;
      const foot = shortened ? mix(sail.foot, sail.yard, 0.34) : sail.foot;
      square({
        ...sail,
        foot,
        x: topOf(at, sail.yard),
        set: !rig.anchored && !struck,
        salt: i * 5,
        led: true,
      });
      if (topsail && (rig.canvas === 'press' || (topsail.when === 'plain' && !shortened)))
        square({ ...topsail, x: topOf(at, topsail.yard), set: !rig.anchored, salt: i * 5 + 2, led: false });
    } else {
      const allLateen = square0 < 0;
      const small = allLateen ? i === 1 : false;
      const set = !rig.anchored && (rig.storm ? small : !(rig.canvas === 'easy' && i > 1 && allLateen));
      const size = !allLateen || i > 0 ? 1 : { easy: 0.74, plain: 0.94, press: 1.06 }[rig.canvas];
      lateen(mast, sail, set, size, i * 5);
    }
  }
  if (sprit?.sail) {
    const [x, y] = [mix(butt[0], nose[0], 0.62), mix(butt[1], nose[1], 0.62) - 0.35];
    const set = !rig.anchored && !shortened;
    square({ x, yard: y, foot: y - 3.1, above: 2, below: 2.2, set, salt: 31, led: false });
  }

  if (build.basket) {
    const [x, y] = basketOf(mainmast);
    sheet(
      18,
      3,
      (u, v) => {
        const r = mix(0.42, 0.85, v);
        return [x + Math.cos(u * 2 * Math.PI) * r, y + v, Math.sin(u * 2 * Math.PI) * r];
      },
      build.wood,
      STRAKES,
      (u) => [u * 18, 0],
    );
    sheet(
      12,
      1,
      (u, v) => [x + Math.cos(u * 2 * Math.PI) * 0.46 * v, y + 0.05, Math.sin(u * 2 * Math.PI) * 0.46 * v],
      DECK,
    );
  }

  // A pennant, flying with the wind.
  const away = (from + 180) * RAD;
  const flown = 0.3 + 0.7 * Math.min(1, rig.strength * 2);
  sheet(
    20,
    2,
    (u, v) => [
      topOf(mainmast.at, mainmast.top) + Math.cos(away) * u * 3.6 * flown,
      mainmast.top - 0.1 - 2 * u * (1 - flown) - (v - 0.5) * 0.45 * (1 - u * 0.8) + Math.sin(u * 9) * 0.1,
      Math.sin(away) * u * 3.6 * flown + Math.sin(u * 8) * 0.18 * u,
    ],
    [0.5, 0.06, 0.04],
  );
};

const mainOf = ({ masts }: Build): Mast => masts.reduce((a, b) => (b.top > a.top ? b : a));
const basketOf = ({ at, sail, top }: Mast): readonly [number, number] => {
  const y = sail.kind === 'square' ? sail.yard + 1.2 : top - 1;
  return [topOf(at, y), y];
};

/** Half widths from hem to neck of a belted tunic: how high, across the shoulders, and front to back. */
const TUNIC = [
  [0.62, 0.2, 0.15],
  [0.8, 0.185, 0.14],
  [0.98, 0.15, 0.11],
  [1.02, 0.145, 0.105],
  [1.18, 0.18, 0.125],
  [1.36, 0.215, 0.12],
  [1.44, 0.17, 0.095],
  [1.49, 0.06, 0.06],
] as const;
const person = ([x, y, z]: Spot, i: number, { sheet, pole }: Workshop): void => {
  const clothes = CLOTHES[i % CLOTHES.length] as Shade;
  const hose = CLOTHES[(i * 2 + 3) % CLOTHES.length] as Shade;
  const cap = CLOTHES[(i * 3 + 1) % CLOTHES.length] as Shade;
  const size = 0.94 + 0.1 * scattered(i, 0.618);
  const facing = scattered(i, 0.414) * 2 * Math.PI;
  const [fs, fc] = [Math.sin(facing), Math.cos(facing)];
  /** Ahead of somebody, up, and to their right. They lean a little, as people on a moving deck do. */
  const on = (ahead: number, up: number, right: number): Spot => {
    const bent = ahead + 0.05 * up * up;
    return [x + (bent * fc - right * fs) * size, y + up * size, z + (bent * fs + right * fc) * size];
  };
  const step = 0.07 + 0.08 * scattered(i, 0.73);
  for (const side of [-1, 1]) {
    const knee = on(side * step * 0.6 + 0.05, 0.4, side * 0.1);
    pole(on(0, 0.75, side * 0.085), knee, 0.085, 0.06, hose, 7);
    pole(knee, on(side * step - 0.03, 0.05, side * 0.11), 0.06, 0.042, hose, 7);
    pole(
      on(side * step - 0.06, 0.03, side * 0.11),
      on(side * step + 0.17, 0.02, side * 0.12),
      0.05,
      0.035,
      ROPE,
      6,
    );
    // One arm in three reaches up for a rope, and the rest hang bent.
    const reach = (i + (side > 0 ? 1 : 0)) % 3 === 0;
    const shoulder = on(0, 1.38, side * 0.19);
    const elbow = reach ? on(0.16, 1.3, side * 0.3) : on(-0.05, 1.1, side * 0.27);
    const hand = reach ? on(0.3, 1.52, side * 0.24) : on(0.17, 0.96, side * 0.2);
    pole(shoulder, elbow, 0.066, 0.05, clothes, 7);
    pole(elbow, hand, 0.05, 0.034, clothes, 7);
    pole(
      hand,
      on(reach ? 0.33 : 0.25, reach ? 1.6 : 0.94, side * (reach ? 0.23 : 0.18)),
      0.036,
      0.026,
      SKIN,
      6,
    );
  }
  sheet(
    12,
    14,
    (u, v) => {
      const at = v * (TUNIC.length - 1);
      const k = Math.min(TUNIC.length - 2, Math.floor(at));
      const [low, high] = [TUNIC[k], TUNIC[k + 1]] as [(typeof TUNIC)[number], (typeof TUNIC)[number]];
      const part = at - k;
      const round = u * 2 * Math.PI;
      // Loose cloth hangs in folds.
      const fold = 1 + 0.07 * Math.max(0, 1 - v * 2) * Math.sin(round * 5 + i);
      return on(
        Math.sin(round) * mix(low[2], high[2], part) * fold,
        mix(low[0], high[0], part),
        Math.cos(round) * mix(low[1], high[1], part) * fold,
      );
    },
    (_, v) => (Math.abs(v - 0.36) < 0.05 ? ROPE : clothes),
  );
  pole(on(0, 1.45, 0), on(0.02, 1.56, 0), 0.052, 0.05, SKIN, 7);
  sheet(
    12,
    10,
    (u, v) => {
      const [round, down] = [u * 2 * Math.PI, v * Math.PI];
      const jaw = 1 - 0.28 * clamped((v - 0.55) / 0.45);
      const hat = v < 0.42 ? 1.14 : 1;
      return on(
        0.03 + 0.1 * Math.sin(down) * Math.sin(round) * jaw * hat,
        1.66 + 0.125 * Math.cos(down) * hat,
        0.078 * Math.sin(down) * Math.cos(round) * jaw * hat,
      );
    },
    (u, v) => (v < 0.42 ? cap : Math.sin(u * 2 * Math.PI) < -0.1 && v < 0.75 ? ROPE : SKIN),
  );
};
/** Where people stand: along the hull, and out to the side. The first is at the helm and the second keeps the lookout. */
const POSTS: readonly (readonly [number, number])[] = [
  [-0.56, 0.12],
  [0.84, 0],
  [-0.14, 0.45],
  [0.72, -0.3],
  [-0.1, -0.55],
  [0.46, 0.55],
  [-0.8, -0.4],
  [0.04, 0.68],
  [0.66, 0.4],
  [0.3, -0.66],
  [-0.88, 0.3],
  [0.5, -0.4],
  [-0.22, -0.12],
  [-0.42, -0.5],
];

export const boat = (rig: Rig): Mesh => {
  const build = BUILDS[rig.ship];
  const shop = workshop(rig.far);
  const main = mainOf(build);
  buildHull(build, shop, rig);
  stow(build, shop, rig, main.at);
  buildRig(build, shop, rig);
  for (const [i, [along, out]] of POSTS.slice(0, rig.people).entries()) {
    const aloft = i === 1 && build.basket;
    const [x, y] = basketOf(main);
    const spot: Spot = aloft
      ? [x - 0.28, y + 0.06, 0]
      : [along * build.half, deckAt(build, along) + 0.08, out * halfBeam(build, along)];
    person(spot, i, shop);
  }
  return shop.finished();
};
