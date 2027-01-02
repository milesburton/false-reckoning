import type { ShipId } from '../content/ships.ts';
import type { Shade } from './shape.ts';

/** A sail on a yard across the ship. Heights are above the water, and widths are from the middle to one end. */
export interface Square {
  readonly kind: 'square';
  readonly yard: number;
  readonly foot: number;
  readonly above: number;
  readonly below: number;
}
/** A three-cornered sail on a slanting yard. Each corner is so far ahead of the mast, and so high. */
export interface Lateen {
  readonly kind: 'lateen';
  readonly low: readonly [number, number];
  readonly peak: readonly [number, number];
  readonly clew: readonly [number, number];
  /** Degrees the yard may swing out over the side. */
  readonly swing: number;
}
export interface Mast {
  readonly at: number;
  readonly top: number;
  readonly thick: number;
  readonly lines: number;
  readonly sail: Square | Lateen;
  /** `press` is set only when she carries all she has. */
  readonly topsail?: Square & { readonly when: 'plain' | 'press' };
}
/** A raised deck from a place along the hull to the nearer end. */
export interface Raised {
  readonly from: number;
  readonly deck: number;
}
/** The shape of one kind of ship. Places along the hull run from -1 at the stern to 1 at the bow; the rest is in metres. */
export interface Build {
  readonly half: number;
  readonly beam: number;
  readonly keel: number;
  /** Height of the side amidships, and how much it rises towards each end. Below 0 the ends have begun to droop. */
  readonly rail: number;
  readonly sheer: { readonly bow: number; readonly stern: number };
  /** How round the bow is, how wide the stern, and how far the stem leans out. */
  readonly bluff: number;
  readonly stern: number;
  readonly rake: number;
  readonly waist: number;
  readonly aft: Raised;
  readonly poop?: Raised;
  readonly fore?: Raised;
  readonly masts: readonly Mast[];
  /** Whether the mainmast has a basket for the lookout. */
  readonly basket: boolean;
  readonly bowsprit?: { readonly to: readonly [number, number]; readonly sail: boolean };
  readonly wood: Shade;
  readonly tar: Shade;
  /** Old repairs, on the hull and in the sails. */
  readonly patches: number;
}

const OAK: Shade = [0.27, 0.16, 0.085];
const TAR: Shade = [0.085, 0.055, 0.035];

/** Sizes start from modern estimates for real ships of 1492: see docs/src/content/docs/reference/ships.md. */
export const BUILDS: Readonly<Record<ShipId, Build>> = {
  // A caravel with square sails, about the size worked out for the Pinta.
  plain: {
    half: 8.5,
    beam: 2.7,
    keel: -2.3,
    rail: 2,
    sheer: { bow: 1, stern: 1.1 },
    bluff: 2.3,
    stern: 0.72,
    rake: 1.5,
    waist: 1.2,
    aft: { from: -0.32, deck: 3.1 },
    fore: { from: 0.6, deck: 3 },
    masts: [
      {
        at: 5.5,
        top: 13.6,
        thick: 0.2,
        lines: 3,
        sail: { kind: 'square', yard: 10.4, foot: 5.5, above: 2.7, below: 3 },
      },
      {
        at: 0.4,
        top: 18.6,
        thick: 0.29,
        lines: 5,
        sail: { kind: 'square', yard: 13.2, foot: 4.8, above: 4.6, below: 4.9 },
        topsail: { kind: 'square', when: 'press', yard: 17.7, foot: 15.3, above: 1.5, below: 2.2 },
      },
      {
        at: -5.4,
        top: 11.2,
        thick: 0.16,
        lines: 3,
        sail: {
          kind: 'lateen',
          low: [2.9, 4.6],
          peak: [-2.9, 13.2],
          clew: [-3.1, 5.1],
          swing: 18,
        },
      },
    ],
    basket: true,
    bowsprit: { to: [12.6, 6.4], sail: false },
    wood: OAK,
    tar: TAR,
    patches: 0,
  },
  // A small nao: round, with high ends and a tall mainmast, about the size guessed for the Santa María.
  roomy: {
    half: 9.5,
    beam: 2.85,
    keel: -3,
    rail: 2.7,
    sheer: { bow: 1.5, stern: 1.9 },
    bluff: 3.2,
    stern: 0.66,
    rake: 1.7,
    waist: 1.7,
    aft: { from: -0.24, deck: 4.1 },
    poop: { from: -0.66, deck: 6.1 },
    fore: { from: 0.56, deck: 5.1 },
    masts: [
      {
        at: 6.2,
        top: 15.2,
        thick: 0.23,
        lines: 3,
        sail: { kind: 'square', yard: 12.2, foot: 7.6, above: 2.9, below: 3.2 },
      },
      {
        at: 0.5,
        top: 22.5,
        thick: 0.42,
        lines: 6,
        sail: { kind: 'square', yard: 15.6, foot: 5.9, above: 5.9, below: 6.3 },
        topsail: { kind: 'square', when: 'plain', yard: 21.3, foot: 18.2, above: 1.8, below: 2.7 },
      },
      {
        at: -6,
        top: 14.4,
        thick: 0.18,
        lines: 3,
        sail: {
          kind: 'lateen',
          low: [3, 7.6],
          peak: [-3.2, 16.6],
          clew: [-3.4, 8.2],
          swing: 18,
        },
      },
    ],
    basket: true,
    bowsprit: { to: [14.6, 9], sail: true },
    wood: [0.2, 0.115, 0.06],
    tar: [0.06, 0.042, 0.03],
    patches: 0,
  },
  // A caravel as they were first built: low, narrow, and with slanting yards on every mast.
  quick: {
    half: 8.2,
    beam: 2.3,
    keel: -2,
    rail: 1.6,
    sheer: { bow: 1.25, stern: 1.2 },
    bluff: 1.55,
    stern: 0.66,
    rake: 2.3,
    waist: 0.9,
    aft: { from: -0.44, deck: 2.6 },
    masts: [
      {
        at: 2,
        top: 12.4,
        thick: 0.25,
        lines: 4,
        sail: {
          kind: 'lateen',
          low: [5.6, 3],
          peak: [-6, 17.4],
          clew: [-3.6, 3.2],
          swing: 42,
        },
      },
      {
        at: -3,
        top: 9.8,
        thick: 0.17,
        lines: 3,
        sail: {
          kind: 'lateen',
          low: [3.1, 4.2],
          peak: [-3.7, 13],
          clew: [-2.7, 4.5],
          swing: 34,
        },
      },
      {
        at: -6.7,
        top: 7.9,
        thick: 0.12,
        lines: 2,
        sail: {
          kind: 'lateen',
          low: [2, 4.3],
          peak: [-2.4, 9.9],
          clew: [-2.1, 4.6],
          swing: 26,
        },
      },
    ],
    basket: false,
    wood: [0.36, 0.2, 0.095],
    tar: [0.1, 0.06, 0.035],
    patches: 0,
  },
  // Four masts, as the Niña may have had. Grey, patched, and drooping at the ends.
  old: {
    half: 7.7,
    beam: 2.5,
    keel: -2.3,
    rail: 2.3,
    sheer: { bow: 0.35, stern: 0.5 },
    bluff: 2.5,
    stern: 0.74,
    rake: 1.2,
    waist: 1.2,
    aft: { from: -0.3, deck: 2.9 },
    masts: [
      {
        at: 5.4,
        top: 12.4,
        thick: 0.2,
        lines: 3,
        sail: { kind: 'square', yard: 9.9, foot: 4.6, above: 2.9, below: 3.2 },
      },
      {
        at: 0.9,
        top: 16.4,
        thick: 0.28,
        lines: 5,
        sail: { kind: 'square', yard: 12.4, foot: 4.8, above: 4.2, below: 4.5 },
        topsail: { kind: 'square', when: 'press', yard: 15.9, foot: 13.9, above: 1.3, below: 1.9 },
      },
      {
        at: -3.6,
        top: 11.2,
        thick: 0.17,
        lines: 3,
        sail: {
          kind: 'lateen',
          low: [2.5, 4.4],
          peak: [-2.9, 13.4],
          clew: [-2.3, 4.9],
          swing: 24,
        },
      },
      {
        at: -6.8,
        top: 8.6,
        thick: 0.12,
        lines: 2,
        sail: {
          kind: 'lateen',
          low: [1.9, 4.3],
          peak: [-2.3, 10.3],
          clew: [-2.1, 4.7],
          swing: 22,
        },
      },
    ],
    basket: true,
    bowsprit: { to: [11.6, 5.2], sail: false },
    wood: [0.25, 0.215, 0.175],
    tar: [0.11, 0.095, 0.08],
    patches: 7,
  },
};
