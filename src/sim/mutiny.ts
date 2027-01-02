import { portOf } from '../content/ports.ts';
import { withLog } from './log.ts';
import { ringleader, shareAgainst, stir } from './mood.ts';
import type { Unrest, Voyage } from './types.ts';

const MUTTER = 0.25;
const DEMAND = 0.45;
const PATIENCE = 3;

const now = (voyage: Voyage, unrest: Unrest): Voyage => ({ ...voyage, unrest, unrestSince: voyage.day });

/** Things said to the crew that have now come due. */
const promisesDue = (voyage: Voyage): Voyage => {
  const due = voyage.promises.filter((p) => voyage.day >= p.by);
  if (due.length === 0) return voyage;
  const left = { ...voyage, promises: voyage.promises.filter((p) => voyage.day < p.by) };
  if (voyage.found || voyage.homebound) return left;
  if (due.some((p) => p.kind === 'turn')) return { ...left, card: { id: 'deadline', ...leader(voyage) } };
  return withLog(stir(left, -7, 4), 'You said land was near. It was not, and they remember');
};
const leader = (voyage: Voyage): { readonly who?: number } => {
  const who = ringleader(voyage)?.id;
  return who === undefined ? {} : { who };
};

/** Unrest climbs one step at a time: muttering, then a demand, then an attempt. Each step is seen before the next. */
export const brew = (morning: Voyage): Voyage => {
  if (morning.ashore || morning.card || morning.ended || morning.crew.length === 0) return morning;
  const voyage = promisesDue(morning);
  if (voyage.card) return voyage;
  const against = shareAgainst(voyage);
  const waited = voyage.day - voyage.unrestSince;
  const promised = voyage.promises.some((p) => p.kind === 'turn');
  if (voyage.unrest !== 'quiet' && against < 0.15 && waited >= 2)
    return withLog(now(voyage, 'quiet'), 'The muttering has stopped');
  if (voyage.unrest === 'quiet')
    return against >= MUTTER
      ? withLog(
          now(voyage, 'muttering'),
          `Muttering below decks. ${ringleader(voyage)?.name} is at the heart of it`,
        )
      : voyage;
  if (against < DEMAND || waited < PATIENCE || promised) return voyage;
  return voyage.unrest === 'muttering'
    ? { ...now(voyage, 'demand'), card: { id: 'demand', ...leader(voyage) } }
    : { ...voyage, unrestSince: voyage.day, card: { id: 'attempt', ...leader(voyage) } };
};

/** A crew that has forced the ship to turn will not steer west again. */
export const willNotSteer = (voyage: Pick<Voyage, 'homebound' | 'found' | 'port'>, course: number): boolean =>
  voyage.homebound && !voyage.found && course > 200 && course < (portOf(voyage) === 'palos' ? 290 : 335);

export const turnedBack = (voyage: Voyage): Voyage => ({
  ...stir(voyage, 4, -25),
  homebound: true,
  promises: [],
  unrest: 'quiet',
  unrestSince: voyage.day,
});
