import type { GoodId } from '../content/goods.ts';
import type { Place, TownId } from '../content/places.ts';
import type { Reckoning } from './reckoning.ts';

export type Part = 'hull' | 'sails';
export type Canvas = 'easy' | 'plain' | 'press';
export type Ration = 'full' | 'short' | 'half';

export interface Batch {
  readonly good: GoodId;
  readonly amount: number;
  /** The day it came aboard. */
  readonly day: number;
}

export interface Sailor {
  readonly id: number;
  readonly name: string;
  /** 0 is dead, 100 is well. */
  readonly health: number;
  /** Days they can go without fresh food before scurvy. */
  readonly reserves: number;
  /** Days of fever left. */
  readonly fever: number;
}

export type Cause = 'scurvy' | 'fever' | 'hunger' | 'thirst' | 'overboard';
/** Home is a win: land was found and the news brought back. */
export type Ending = 'home' | 'empty-handed' | 'sunk' | 'lost' | 'given-up';

export interface LogEntry {
  readonly day: number;
  readonly text: string;
  /** Why the automatic captain did it. */
  readonly why?: string;
}

export interface Sight {
  readonly shore: 'home' | 'old' | 'new';
  /** Directions in which land can be seen. */
  readonly bearings: readonly number[];
  readonly town?: TownId;
}

export interface Voyage {
  readonly seed: number;
  /** Day 0 is 1 August 1491. */
  readonly day: number;
  readonly auto: boolean;
  /** Where she really is. Only the simulation may look: see `known.ts`. */
  readonly truth: Place;
  readonly trueTrack: readonly Place[];
  readonly reckoning: Reckoning;
  readonly track: readonly Place[];
  /** In a town, or on a shore nobody aboard has a name for. */
  readonly ashore?: TownId | 'new';
  readonly course: number;
  readonly sight?: Sight;
  /** Land stopped her today. */
  readonly barred: boolean;
  /** Where the new land was believed to be when it was first reached. */
  readonly found?: { readonly at: Place; readonly day: number };
  /** New coast seen, drawn where it was believed to be. */
  readonly coast: readonly Place[];
  readonly ended?: { readonly how: Ending; readonly text: string };
  /** Ducats. */
  readonly money: number;
  readonly hull: number;
  readonly sails: number;
  readonly stores: readonly Batch[];
  readonly crew: readonly Sailor[];
  readonly canvas: Canvas;
  readonly ration: Ration;
  readonly called: readonly TownId[];
  readonly log: readonly LogEntry[];
  readonly deaths: Readonly<Partial<Record<Cause, number>>>;
}

type Order =
  | { readonly type: 'buy'; readonly good: GoodId; readonly amount: number }
  | { readonly type: 'discard'; readonly good: GoodId; readonly amount: number }
  | { readonly type: 'mend'; readonly part: Part }
  | { readonly type: 'steer'; readonly course: number }
  | { readonly type: 'setSail'; readonly course: number }
  | { readonly type: 'land' }
  | { readonly type: 'setCanvas'; readonly canvas: Canvas }
  | { readonly type: 'setRation'; readonly ration: Ration }
  | { readonly type: 'giveUp' }
  | { readonly type: 'setAuto'; readonly on: boolean };

export type Command = Order & { readonly why?: string };
