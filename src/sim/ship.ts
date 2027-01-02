import { SHIPS } from '../content/ships.ts';
import { clamp } from './random.ts';
import { speedFor } from './sailing.ts';
import { weight } from './stores.ts';
import type { Voyage } from './types.ts';
import type { Wind } from './winds.ts';

/** People needed to sail her at her best, and at all. */
export const HANDS = 8;
export const FEWEST = 5;
export const BERTHS = 14;
/** Sea miles in a day for each metre a second. */
const DAILY = 86_400 / 1852;

export const roomLeft = (voyage: Pick<Voyage, 'stores' | 'ship'>): number =>
  SHIPS[voyage.ship].hold - weight(voyage.stores);

type Rig = Pick<Voyage, 'canvas' | 'sails' | 'crew' | 'ship'>;
export const milesFor = ({ canvas, sails, crew, ship }: Rig, course: number, wind: Wind): number =>
  DAILY *
  speedFor(ship, canvas, course, wind) *
  (0.45 + 0.55 * (sails / 100)) *
  clamp(crew.length / HANDS, 0.25, 1);

/** Damage from a day at sea. Too much sail in a storm is what breaks ships. */
export const wear = (
  { canvas, ship }: Pick<Voyage, 'canvas' | 'ship'>,
  wind: Wind,
): { readonly hull: number; readonly sails: number } => {
  const stormy = wind.kind === 'storm';
  const age = SHIPS[ship].wear;
  const strain = { easy: 0.6, plain: 1.3, press: 2.4 }[canvas] * age;
  return {
    hull: 0.12 * age + (stormy ? 4.5 * strain : 0),
    sails: 0.18 * strain + (stormy ? 6 * strain : 0),
  };
};
