import type { GoodId } from '../content/goods.ts';
import type { Skill, Temper, Want } from '../content/people.ts';
import type { Place, TownId } from '../content/places.ts';
import type { PortId } from '../content/ports.ts';
import type { ShipId } from '../content/ships.ts';
import type { ShoreId } from '../content/shores.ts';
import type { Charts, WindNote } from './atlas.ts';
import type { CardId } from './cards.ts';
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
  readonly skill: Skill;
  readonly temper: Temper;
  readonly want: Want;
  /** Trust in the captain, and fear of the voyage, from 0 to 100. */
  readonly trust: number;
  readonly fear: number;
  /** 0 is dead, 100 is well. */
  readonly health: number;
  /** Days they can go without fresh food before scurvy. */
  readonly reserves: number;
  /** Days of fever left. */
  readonly fever: number;
}

/** What two people are to each other. Kept by id, so it may name somebody who is not aboard. */
export interface Tie {
  readonly between: readonly [number, number];
  readonly kind: 'friends' | 'grudge';
}

export type Cause = 'scurvy' | 'fever' | 'hunger' | 'thirst' | 'overboard';
/** Home is a win: land was found and the news brought back. */
export type Ending = 'home' | 'empty-handed' | 'sunk' | 'lost' | 'overthrown' | 'given-up';
/** What the captain tells the crew about each day's distance. */
export type Tale = 'true' | 'short' | 'half';
export type Unrest = 'quiet' | 'muttering' | 'demand';

export interface Card {
  readonly id: CardId;
  /** The people it is about. */
  readonly who?: number;
  readonly other?: number;
}

export interface Pledge {
  /** To turn back, or that land is near. */
  readonly kind: 'turn' | 'land';
  readonly by: number;
}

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
  /** The real year whose weather she meets. Older voyages have none, and sail by monthly averages. */
  readonly year?: number;
  /** Where she set out from, if not from Palos: read it with `portOf`. */
  readonly port?: PortId;
  readonly day: number;
  /** The date of day 0, in days from 1 January. */
  readonly leaves: number;
  readonly ship: ShipId;
  /** What earlier voyages brought home. */
  readonly charts: Charts;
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
  readonly found?: {
    readonly at: Place;
    readonly day: number;
  };
  /** Each new shore she came to. It says where she really is, so only the simulation may look. */
  readonly landings: readonly ShoreId[];
  /** Did harm on a new shore. Word of it goes ahead of the ship. */
  readonly wronged?: true;
  /** A copy of the chart went overboard in a barrel. */
  readonly barrel?: true;
  /** New coast seen, drawn where it was believed to be. */
  readonly coast: readonly Place[];
  /** The real place of each piece of `coast`. Only the simulation may look. */
  readonly surveyed: readonly Place[];
  /** Miles the pilot might have been out, east or west, when the first of it was drawn. */
  readonly coastDoubt: number;
  /** The wind of each day at sea, where the pilot thought they were. */
  readonly winds: readonly Omit<WindNote, 'days'>[];
  /** The last anybody at home would hear of her. */
  readonly lastSeen?: { readonly town: TownId; readonly course: number; readonly day: number };
  readonly ended?: { readonly how: Ending; readonly text: string };
  /** Ducats. */
  readonly money: number;
  readonly hull: number;
  readonly sails: number;
  readonly stores: readonly Batch[];
  readonly crew: readonly Sailor[];
  readonly ties: readonly Tie[];
  /** Everybody ever signed on, so nobody is offered twice. */
  readonly signed: readonly number[];
  /** Miles since known land: as the pilot reckons them, and as the crew were told. */
  readonly logged: number;
  readonly told: number;
  readonly tale: Tale;
  readonly unrest: Unrest;
  /** The day unrest last changed. */
  readonly unrestSince: number;
  readonly promises: readonly Pledge[];
  /** The crew have forced her to turn for home. */
  readonly homebound: boolean;
  /** Something that needs an answer before the day goes on. */
  readonly card?: Card;
  readonly lastCard: number;
  readonly seen: readonly CardId[];
  readonly canvas: Canvas;
  readonly ration: Ration;
  readonly called: readonly TownId[];
  readonly log: readonly LogEntry[];
  readonly deaths: Readonly<Partial<Record<Cause, number>>>;
}

type Order =
  | { readonly type: 'buy'; readonly good: GoodId; readonly amount: number }
  | { readonly type: 'discard'; readonly good: GoodId; readonly amount: number }
  | { readonly type: 'hire'; readonly id: number }
  | { readonly type: 'dismiss'; readonly id: number }
  | { readonly type: 'setTale'; readonly tale: Tale }
  /** Answers a card, by the place of the answer in its list. */
  | { readonly type: 'choose'; readonly option: number }
  | { readonly type: 'mend'; readonly part: Part }
  | { readonly type: 'steer'; readonly course: number }
  | { readonly type: 'setSail'; readonly course: number }
  | { readonly type: 'land' }
  | { readonly type: 'setCanvas'; readonly canvas: Canvas }
  | { readonly type: 'setRation'; readonly ration: Ration }
  | { readonly type: 'giveUp' }
  | { readonly type: 'setAuto'; readonly on: boolean };

export type Command = Order & { readonly why?: string };
