/** Prices are in ducats and weights are guesses for play. No good source for a small ship of the 1490s has been read. */
export type GoodId = 'salt-meat' | 'biscuit' | 'fresh-food' | 'water' | 'wine' | 'timber' | 'canvas';
export type GoodKind = 'food' | 'water' | 'wine' | 'spare';

export interface Good {
  readonly name: string;
  readonly unit: string;
  readonly kind: GoodKind;
  readonly tonnes: number;
  readonly price: number;
  /** How many people one unit serves for a day. */
  readonly serves: number;
  /** Days before it starts to go off. */
  readonly keeps: number;
  readonly use: string;
}

const ALWAYS = 100_000;
const good = (
  name: string,
  unit: string,
  kind: GoodKind,
  tonnes: number,
  price: number,
  serves: number,
  keeps: number,
  use: string,
): Good => ({ name, unit, kind, tonnes, price, serves, keeps, use });

export const GOODS: Readonly<Record<GoodId, Good>> = {
  biscuit: good("Ship's biscuit", 'sack', 'food', 0.04, 3, 50, 220, 'Dull, but it keeps'),
  'salt-meat': good('Salt meat', 'barrel', 'food', 0.08, 6, 50, 300, 'Keeps longest'),
  'fresh-food': good('Fresh food', 'crate', 'food', 0.06, 2, 24, 14, 'Prevents scurvy, but soon rots'),
  water: good('Water', 'cask', 'water', 0.25, 1, 50, 70, 'Turns foul after ten weeks'),
  wine: good('Wine', 'cask', 'wine', 0.25, 8, 100, 400, 'A cup a day lifts spirits'),
  timber: good('Timber', 'load', 'spare', 0.3, 5, 0, ALWAYS, 'Mends the hull'),
  canvas: good('Canvas', 'bolt', 'spare', 0.05, 5, 0, ALWAYS, 'Mends the sails'),
};
export const GOOD_IDS = Object.keys(GOODS) as readonly GoodId[];
