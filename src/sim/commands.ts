import { GOODS } from '../content/goods.ts';
import { SKILLS } from '../content/people.ts';
import { PLACES } from '../content/places.ts';
import { portOf } from '../content/ports.ts';
import { answer, greet } from './cards.ts';
import { hasSkill, onTheQuay } from './crew.ts';
import { withLog } from './log.ts';
import { stir } from './mood.ts';
import { willNotSteer } from './mutiny.ts';
import { clamp } from './random.ts';
import { certain } from './reckoning.ts';
import { BERTHS, FEWEST, roomLeft } from './ship.ts';
import { seenAshore, shoreAt } from './shores.ts';
import { pointOf, turn } from './sphere.ts';
import { addStores, amountOf, removeStores } from './stores.ts';
import { friendsOf } from './ties.ts';
import type { Command, Part, Voyage } from './types.ts';

export type Outcome = { readonly voyage: Voyage } | { readonly problem: string };
const no = (problem: string): Outcome => ({ problem });
const whole = (amount: number): boolean => Number.isInteger(amount) && amount > 0;
const units = (amount: number, unit: string): string => `${amount} ${unit}${amount === 1 ? '' : 's'}`;

export const priceIn = (voyage: Pick<Voyage, 'ashore'>, good: keyof typeof GOODS): number | undefined =>
  voyage.ashore && voyage.ashore !== 'new'
    ? Math.ceil(GOODS[good].price * PLACES[voyage.ashore].dear)
    : undefined;

const MENDS: Readonly<Record<Part, 'timber' | 'canvas'>> = { hull: 'timber', sails: 'canvas' };
export const MENDED = 9;

const goAshore = (voyage: Voyage, why?: string): Outcome => {
  const { sight } = voyage;
  if (voyage.ashore) return no('You are already ashore');
  if (!sight) return no('There is no land in sight');
  if (sight.shore === 'home') {
    const how = voyage.found ? 'home' : 'empty-handed';
    const text = voyage.found ? 'Home, with news of land across the ocean' : 'Home again, with nothing found';
    return { voyage: withLog({ ...voyage, ended: { how, text } }, text, why) };
  }
  if (sight.town) {
    const { name, at } = PLACES[sight.town];
    const called = [...voyage.called.filter((t) => t !== sight.town), sight.town];
    return {
      voyage: greet(
        withLog(
          { ...voyage, ashore: sight.town, truth: at, reckoning: certain(at), called },
          `Anchored at ${name}`,
          why,
        ),
      ),
    };
  }
  if (sight.shore === 'old') return no('There is no harbour on this shore');
  const at = voyage.reckoning.at;
  const first = !voyage.found;
  const { empty, quiet } = seenAshore(voyage);
  return {
    voyage: withLog(
      {
        ...(first
          ? { ...stir(voyage, 22, -40), promises: [], unrest: 'quiet' as const, unrestSince: voyage.day }
          : voyage),
        ashore: 'new',
        found: voyage.found ?? { at, day: voyage.day },
        landings: [...voyage.landings, shoreAt(voyage.truth)],
      },
      first
        ? `Went ashore on land that is on no chart aboard. ${empty ? 'Nobody lives here' : quiet ? 'Nobody came to meet us' : 'People already live here'}`
        : 'Went ashore again',
      why,
    ),
  };
};

export const attempt = (voyage: Voyage, command: Command): Outcome => {
  const { why } = command;
  if (command.type === 'setAuto') return { voyage: { ...voyage, auto: command.on } };
  if (voyage.ended) return no('The voyage is over');
  if (command.type === 'choose') {
    const after = answer(voyage, command.option);
    return typeof after === 'string' ? no(after) : { voyage: after };
  }
  if (voyage.card && command.type !== 'giveUp') return no('The crew are waiting for an answer');
  switch (command.type) {
    case 'buy': {
      const { good, amount } = command;
      const price = priceIn(voyage, good);
      if (price === undefined) return no('There is nobody to buy from here');
      if (!whole(amount)) return no('Buy at least one');
      if (price * amount > voyage.money) return no('Not enough money');
      if (GOODS[good].tonnes * amount > roomLeft(voyage) + 1e-9) return no('The hold is full');
      const next = {
        ...voyage,
        money: voyage.money - price * amount,
        stores: addStores(voyage.stores, { good, amount, day: voyage.day }),
      };
      return {
        voyage: withLog(
          next,
          `Bought ${GOODS[good].name.toLowerCase()}: ${units(amount, GOODS[good].unit)}`,
          why,
        ),
      };
    }
    case 'discard': {
      const { good, amount } = command;
      if (!(amount > 0) || amountOf(voyage.stores, good) <= 0) return no('There is none aboard');
      const next = { ...voyage, stores: removeStores(voyage.stores, good, amount) };
      return { voyage: withLog(next, `Threw out ${GOODS[good].name.toLowerCase()}`, why) };
    }
    case 'hire': {
      if (!voyage.ashore || voyage.ashore === 'new') return no('Nobody can be hired here');
      const sailor = onTheQuay(voyage.seed, voyage.ashore, voyage.signed).find((s) => s.id === command.id);
      if (!sailor) return no('They are not here');
      const { fee, name } = SKILLS[sailor.skill];
      if (voyage.crew.length >= BERTHS) return no('There is no room for more people');
      if (fee > voyage.money) return no('Not enough money');
      const next = {
        ...voyage,
        money: voyage.money - fee,
        crew: [...voyage.crew, sailor],
        signed: [...voyage.signed, sailor.id],
      };
      return { voyage: withLog(next, `Signed on ${sailor.name}, ${name.toLowerCase()}`, why) };
    }
    case 'dismiss': {
      const sailor = voyage.crew.find((s) => s.id === command.id);
      if (!voyage.ashore || voyage.ashore === 'new') return no('Nobody can be left here against their will');
      if (!sailor) return no('They are not aboard');
      const friends = friendsOf(voyage, sailor.id);
      const missed = stir(voyage, -6, 0, (s) => friends.includes(s));
      return {
        voyage: withLog(
          { ...missed, crew: missed.crew.filter((s) => s.id !== sailor.id) },
          `Paid off ${sailor.name}`,
          why,
        ),
      };
    }
    case 'setTale':
      return {
        voyage: withLog(
          { ...voyage, tale: command.tale },
          {
            true: 'Told the crew the true distance',
            short: 'Began to give out short distances',
            half: 'Began to give out half the distance',
          }[command.tale],
          why,
        ),
      };
    case 'mend': {
      const { part } = command;
      const spare = MENDS[part];
      if (voyage[part] >= 100) return no('Nothing to mend');
      if (amountOf(voyage.stores, spare) < 1) return no(`There is no ${spare} aboard`);
      const next = {
        ...voyage,
        [part]: clamp(
          voyage[part] + MENDED + (part === 'hull' && hasSkill(voyage, 'carpenter') ? 6 : 0),
          0,
          100,
        ),
        stores: removeStores(voyage.stores, spare, 1),
      };
      return { voyage: withLog(next, `Mended the ${part}`, why) };
    }
    case 'steer': {
      if (voyage.ashore) return no('She is at anchor');
      if (!Number.isFinite(command.course)) return no('That is not a course');
      const course = turn(command.course);
      if (willNotSteer(voyage, course)) return no('They will not steer west again');
      return { voyage: withLog({ ...voyage, course }, `Steered ${pointOf(course)}`, why) };
    }
    case 'setSail': {
      if (!voyage.ashore) return no('She is already at sea');
      if (!Number.isFinite(command.course)) return no('That is not a course');
      if (voyage.crew.length < FEWEST) return no(`She needs at least ${FEWEST} people`);
      const course = turn(command.course);
      const { ashore, ...left } = voyage;
      // The shore she is leaving is no news to anybody.
      const afloat: Voyage =
        ashore === 'new'
          ? left
          : {
              ...left,
              sight: { shore: ashore === portOf(voyage) ? 'home' : 'old', bearings: [], town: ashore },
            };
      const lastSeen = ashore === 'new' ? {} : { lastSeen: { town: ashore, course, day: voyage.day } };
      return {
        voyage: withLog({ ...afloat, ...lastSeen, course }, `Set sail, steering ${pointOf(course)}`, why),
      };
    }
    case 'land':
      return goAshore(voyage, why);
    case 'setCanvas':
      return {
        voyage: withLog(
          { ...voyage, canvas: command.canvas },
          { easy: 'Shortened sail', plain: 'Set plain sail', press: 'Set all sail' }[command.canvas],
          why,
        ),
      };
    case 'setRation':
      return {
        voyage: withLog({ ...voyage, ration: command.ration }, `Ordered ${command.ration} rations`, why),
      };
    case 'giveUp':
      return {
        voyage: withLog(
          { ...voyage, ended: { how: 'given-up', text: 'You gave up the voyage' } },
          'Gave up the voyage',
          why,
        ),
      };
  }
};
