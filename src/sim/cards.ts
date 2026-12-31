import type { Skill } from '../content/people.ts';
import { hasSkill } from './crew.ts';
import type { Known } from './known.ts';
import { landAhead } from './land.ts';
import { withLog } from './log.ts';
import { averageTrust, isAgainst, stir } from './mood.ts';
import { turnedBack } from './mutiny.ts';
import { clamp, hash, pick } from './random.ts';
import { SALT } from './salts.ts';
import { pointOf } from './sphere.ts';
import { amountOf, removeStores } from './stores.ts';
import type { Card, Pledge, Sailor, Voyage } from './types.ts';

export type CardId =
  | 'weed'
  | 'birds'
  | 'cloud'
  | 'theft'
  | 'quarrel'
  | 'sick'
  | 'swim'
  | 'leak'
  | 'weevils'
  | 'count'
  | 'no-wind-home'
  | 'feast'
  | 'overboard'
  | 'omen'
  | 'stay'
  | 'demand'
  | 'deadline'
  | 'attempt';

interface People {
  readonly who: string;
  readonly other: string;
}
interface Answer {
  readonly label: string;
  /** What it costs or risks, said before choosing. */
  readonly gist: string;
  readonly can?: (v: Pick<Voyage, 'stores' | 'money' | 'crew'>) => boolean;
  /** Roll is from 0 to 1 and decides anything uncertain. */
  readonly does: (v: Voyage, roll: number, card: Card) => Voyage;
}
interface Kind {
  readonly title: string;
  readonly text: (people: People, view: Pick<Known, 'told' | 'logged' | 'crew'>) => string;
  /** How likely it is today beside the others. Nothing means it is never drawn by chance. */
  readonly odds?: (v: Voyage) => number;
  readonly cast?: 'one' | 'two' | Skill;
  readonly answers: readonly Answer[];
}

const outbound = (v: Voyage): boolean => !v.found && !v.homebound && v.called.length > 1;
const daysOut = (v: Voyage): number => v.reckoning.east.days;
const is = (id: number | undefined) => (s: Sailor) => s.id === id;
const but = (id: number | undefined) => (s: Sailor) => s.id !== id;
const promise = (v: Voyage, kind: Pledge['kind'], days: number): Voyage => ({
  ...v,
  promises: [...v.promises.filter((p) => p.kind !== kind), { kind, by: v.day + days }],
});
const without = (v: Voyage, id: number | undefined): Voyage => ({ ...v, crew: v.crew.filter(but(id)) });
const hurt = (v: Voyage, id: number | undefined, harm: number): Voyage => ({
  ...v,
  crew: v.crew.map((s) => (s.id === id ? { ...s, health: clamp(s.health - harm, 5, 100) } : s)),
});
const use = (v: Voyage, good: Parameters<typeof amountOf>[1], amount: number): Voyage => ({
  ...v,
  stores: removeStores(v.stores, good, amount),
});
const holds = (good: Parameters<typeof amountOf>[1], amount: number) => (v: Pick<Voyage, 'stores'>) =>
  amountOf(v.stores, good) >= amount;
const nameOf = (v: Pick<Voyage, 'crew'>, id: number | undefined): string =>
  v.crew.find(is(id))?.name ?? 'Somebody';
/** People listen to a captain they trust. */
const heard = (v: Voyage, roll: number, ease = 0): boolean => roll < averageTrust(v) / 100 + ease;
const truthOut = (v: Voyage): Voyage => ({ ...v, told: v.logged, tale: 'true' });
const round = (n: number): number => Math.round(n / 10) * 10;
const BRIBE = 5;
const bribe = (v: Pick<Voyage, 'crew'>): number => BRIBE * v.crew.length;

/** Blows if it comes to it. Those who trust you stand with you; the rest against. */
const fight = (v: Voyage, roll: number, card: Card): Voyage => {
  const against = v.crew.filter(isAgainst).length;
  const withYou = v.crew.length - against;
  const won = roll < clamp(0.5 + (withYou + 1.5 - against) * 0.12, 0.05, 0.95);
  if (!won) {
    const text = `They took the ship from you, led by ${nameOf(v, card.who)}`;
    return withLog({ ...v, ended: { how: 'overthrown', text } }, text);
  }
  const calm = { ...stir(hurt(v, card.who, 45), -6, -22), unrest: 'muttering' as const, unrestSince: v.day };
  return withLog(calm, `You kept the ship, at a price. ${nameOf(v, card.who)} is badly hurt`);
};

export const CARDS: Readonly<Record<CardId, Kind>> = {
  weed: {
    title: 'Weed on the water',
    text: () =>
      'Green weed lies on the sea as far as anyone can see. Some say it must have come from rocks near land.',
    odds: (v) => (outbound(v) && daysOut(v) > 8 ? 2 : 0),
    answers: [
      {
        label: 'Tell them land is near',
        gist: 'Calms everyone, but they will expect it within a week',
        does: (v) => withLog(promise(stir(v, 2, -14), 'land', 7), 'Told them the weed means land is near'),
      },
      {
        label: 'Stop and measure the depth',
        gist: 'Honest, and settles some nerves',
        does: (v) =>
          withLog(stir(v, 3, -5), 'Let down a line and found no bottom. They were glad to have tried'),
      },
      {
        label: 'Say nothing',
        gist: 'They will make up their own minds',
        does: (v, roll) =>
          withLog(
            stir(v, 0, roll < 0.5 ? 6 : -3),
            roll < 0.5 ? 'Some fear the weed will trap the ship' : 'They took the weed for a good sign',
          ),
      },
    ],
  },
  birds: {
    title: 'Birds',
    text: () =>
      'Small birds pass over the ship at dusk, all flying the same way. Birds like these do not sleep on the sea.',
    answers: [
      {
        label: 'Follow them',
        gist: 'Changes course the way they flew',
        does: (v) => {
          const way = landAhead(v.truth);
          return way === undefined
            ? withLog(v, 'The birds were soon lost to sight')
            : withLog({ ...stir(v, 5, -12), course: way }, `Followed the birds, steering ${pointOf(way)}`);
        },
      },
      {
        label: 'Hold this course',
        gist: 'You trust your own plan. Not everyone will',
        does: (v) => withLog(stir(v, -3, -5), 'Let the birds go their own way'),
      },
    ],
  },
  cloud: {
    title: 'Land ho!',
    text: ({ who }) => `${who} swears there is land, low and grey, to the south-west. You are not so sure.`,
    odds: (v) => (outbound(v) && daysOut(v) > 12 ? 1.6 : 0),
    cast: 'one',
    answers: [
      {
        label: 'Steer for it',
        gist: 'Everyone cheers, for now',
        does: (v, _, card) =>
          withLog(
            { ...stir(stir(v, 2, 7), 6, 0, is(card.who)), course: 225 },
            'By morning the land was a bank of cloud',
          ),
      },
      {
        label: 'Call it a cloud',
        gist: `Spares them false hope, but shames the one who called`,
        does: (v, _, card) =>
          withLog(
            stir(stir(v, 1, 3), -14, 0, is(card.who)),
            `It was a cloud. ${nameOf(v, card.who)} will not forget being doubted`,
          ),
      },
    ],
  },
  theft: {
    title: 'A thief',
    text: ({ who }) => `${who} has been caught in the hold at night with a pocket full of biscuit.`,
    odds: (v) => (daysOut(v) > 5 ? 1 : 0) + (v.ration === 'full' ? 0 : 2),
    cast: 'one',
    answers: [
      {
        label: 'Punish them before everyone',
        gist: 'Order is kept, by fear',
        does: (v, _, card) =>
          withLog(
            stir(stir(hurt(v, card.who, 15), 1, 4), -28, 8, is(card.who)),
            `${nameOf(v, card.who)} was punished`,
          ),
      },
      {
        label: 'Stop their wine',
        gist: 'Mild. Some will think you soft',
        does: (v, _, card) =>
          withLog(stir(stir(v, -2, 0), -6, 0, is(card.who)), `${nameOf(v, card.who)} goes without wine`),
      },
      {
        label: 'Forgive them',
        gist: 'One loyal friend. The rest may not like it',
        does: (v, _, card) =>
          withLog(stir(stir(v, -6, 0, but(card.who)), 25, 0, is(card.who)), `Forgave ${nameOf(v, card.who)}`),
      },
    ],
  },
  quarrel: {
    title: 'Knives drawn',
    text: ({ who, other }) =>
      `${who} and ${other} have come to blows, and each blames the other. Both want you to judge.`,
    odds: (v) => (daysOut(v) > 4 ? 1.3 : 0),
    cast: 'two',
    answers: [
      {
        label: 'Take the first one’s side',
        gist: 'Wins one, loses the other',
        does: (v, _, card) =>
          withLog(
            stir(stir(v, 14, 0, is(card.who)), -22, 0, is(card.other)),
            `Judged for ${nameOf(v, card.who)}`,
          ),
      },
      {
        label: 'Take the second one’s side',
        gist: 'Wins one, loses the other',
        does: (v, _, card) =>
          withLog(
            stir(stir(v, 14, 0, is(card.other)), -22, 0, is(card.who)),
            `Judged for ${nameOf(v, card.other)}`,
          ),
      },
      {
        label: 'Punish both',
        gist: 'Fair, and nobody thanks you',
        does: (v, _, card) =>
          withLog(
            stir(stir(v, 2, 0), -13, 0, (s) => s.id === card.who || s.id === card.other),
            'Punished both of them alike',
          ),
      },
    ],
  },
  sick: {
    title: 'A bad night',
    text: ({ who }) => `${who} is shaking with fever and asks for wine and a dry place to lie: your cabin.`,
    odds: (v) => (daysOut(v) > 3 ? 0.8 : 0),
    cast: 'one',
    answers: [
      {
        label: 'Give up your cabin',
        gist: 'Everyone will hear of it',
        does: (v, _, card) =>
          withLog(
            stir(stir(v, 4, 0), 18, -6, is(card.who)),
            `${nameOf(v, card.who)} slept in your cabin and is mending`,
          ),
      },
      {
        label: 'No favours',
        gist: 'The same for all. They may get worse',
        does: (v, _, card) =>
          withLog(
            stir(
              {
                ...v,
                crew: v.crew.map((s) => (s.id === card.who ? { ...s, fever: Math.max(s.fever, 6) } : s)),
              },
              -16,
              6,
              is(card.who),
            ),
            `${nameOf(v, card.who)} is worse`,
          ),
      },
    ],
  },
  swim: {
    title: 'A sea like a river',
    text: () => 'There is hardly a breath of wind and the water is as smooth as glass. They ask to swim.',
    odds: (v) => (daysOut(v) > 3 ? 0.9 : 0),
    answers: [
      {
        label: 'Let them swim',
        gist: 'Good for spirits, with a small risk',
        does: (v, roll) =>
          roll < 0.06
            ? withLog(stir(v, -4, 10), 'Something large moved below them. They will not swim again')
            : withLog(stir(v, 6, -10), 'They swam and laughed for the first time in days'),
      },
      {
        label: 'Keep them at work',
        gist: 'The sails get some care',
        does: (v) =>
          withLog(
            { ...stir(v, -5, 0), sails: clamp(v.sails + 5, 0, 100) },
            'Set them to sewing sails instead',
          ),
      },
    ],
  },
  leak: {
    title: 'Water in the hold',
    text: () => 'A seam has opened below the waterline, and the water is gaining.',
    odds: (v) => (daysOut(v) > 2 ? 0.5 + (100 - v.hull) / 40 : 0),
    answers: [
      {
        label: 'Use a load of timber',
        gist: 'Costs one timber',
        can: holds('timber', 1),
        does: (v) =>
          withLog(
            use(v, 'timber', 1),
            hasSkill(v, 'carpenter') ? 'The carpenter closed the seam' : 'Closed the seam',
          ),
      },
      {
        label: 'Everyone to the pumps',
        gist: 'Wears people out, and the hull suffers',
        does: (v) =>
          withLog(
            {
              ...stir(v, -2, 6),
              hull: clamp(v.hull - 8, 1, 100),
              crew: stir(v, -2, 6).crew.map((s) => ({ ...s, health: clamp(s.health - 7, 5, 100) })),
            },
            'Pumped for two days until the seam closed',
          ),
      },
    ],
  },
  weevils: {
    title: 'The biscuit is alive',
    text: () => 'Three sacks of biscuit are crawling with weevils.',
    odds: (v) => (daysOut(v) > 10 && amountOf(v.stores, 'biscuit') >= 4 ? 1 : 0),
    answers: [
      {
        label: 'Throw them overboard',
        gist: 'Loses three sacks',
        does: (v) => withLog(stir(use(v, 'biscuit', 3), 3, 2), 'Threw three sacks of biscuit overboard'),
      },
      {
        label: 'Eat them in the dark',
        gist: 'Food is food. They will grumble',
        does: (v) =>
          withLog(
            stir(stir(v, -6, 0), -10, 0, (s) => s.want === 'food'),
            'Ate the biscuit, weevils and all',
          ),
      },
    ],
  },
  count: {
    title: 'A different count',
    text: ({ who }, view) =>
      `${who} has kept a private count, and says you have sailed ${round(view.logged)} miles, not the ${round(view.told)} you gave out. Everyone is listening.`,
    cast: 'one',
    answers: [
      {
        label: 'Admit it',
        gist: 'They learn the true distance. It will sting',
        does: (v) => withLog(truthOut(stir(v, -12, 8)), 'Admitted the count was false'),
      },
      {
        label: 'Say they are mistaken',
        gist: 'Works if they trust you. If not, it is far worse',
        does: (v, roll, card) =>
          heard(v, roll, -0.05)
            ? withLog(stir(v, -18, 0, is(card.who)), `They believed you, not ${nameOf(v, card.who)}`)
            : withLog(
                truthOut(stir(v, -27, 14)),
                'They worked it out for themselves. Now they doubt everything you say',
              ),
      },
    ],
  },
  'no-wind-home': {
    title: 'The wind never changes',
    text: ({ who }) =>
      `${who} says what others are thinking: this wind blows only west, so how will anyone ever sail home?`,
    odds: (v) => (outbound(v) && daysOut(v) > 7 ? 2 : 0),
    cast: 'one',
    answers: [
      {
        label: 'Say the wind is different further north',
        gist: 'You believe it. Will they?',
        does: (v, roll) =>
          heard(v, roll, 0.1)
            ? withLog(stir(v, 3, -12), 'Talked of other winds, and they listened')
            : withLog(stir(v, -3, 6), 'Talked of other winds. Nobody was convinced'),
      },
      {
        label: 'Promise extra pay',
        gist: 'Costs a ducat each',
        can: (v) => v.money >= v.crew.length,
        does: (v) =>
          withLog(
            stir({ ...stir(v, 3, -5), money: v.money - v.crew.length }, 8, 0, (s) => s.want === 'money'),
            'Paid everyone a ducat to stop worrying',
          ),
      },
      {
        label: 'Tell them to get back to work',
        gist: 'Quick, and remembered',
        does: (v, _, card) => withLog(stir(stir(v, -4, 5), -12, 0, is(card.who)), 'Sent them back to work'),
      },
    ],
  },
  feast: {
    title: 'A feast day',
    text: () => 'It is a saint’s day, and everyone aboard knows it. They are looking at the wine.',
    odds: (v) => (daysOut(v) > 6 ? 1.2 : 0),
    answers: [
      {
        label: 'Open a cask',
        gist: 'Costs one cask of wine',
        can: holds('wine', 1),
        does: (v) => withLog(stir(use(v, 'wine', 1), 8, -10), 'Kept the feast, and sang until dark'),
      },
      {
        label: 'Say a prayer and sail on',
        gist: 'Costs nothing but goodwill',
        does: (v) => withLog(stir(v, -4, -2), 'Kept the feast with a prayer and no wine'),
      },
    ],
  },
  overboard: {
    title: 'Man overboard',
    text: ({ who }) =>
      `${who} has gone over the side in a rising sea. The ship is already leaving them behind.`,
    odds: (v) => (daysOut(v) > 2 && v.crew.length > 6 ? 0.25 : 0),
    cast: 'one',
    answers: [
      {
        label: 'Turn the ship',
        gist: 'Risks the sails. You may still be too late',
        does: (v, roll, card) => {
          const back = { ...v, sails: clamp(v.sails - 9, 5, 100) };
          return roll < (hasSkill(v, 'lookout') ? 0.85 : 0.6)
            ? withLog(
                stir(stir(back, 10, -3), 25, 0, is(card.who)),
                `Pulled ${nameOf(v, card.who)} out alive`,
              )
            : withLog(
                {
                  ...stir(without(back, card.who), 4, 6),
                  deaths: { ...v.deaths, overboard: (v.deaths.overboard ?? 0) + 1 },
                },
                `Searched until dark. ${nameOf(v, card.who)} was gone`,
              );
        },
      },
      {
        label: 'Sail on',
        gist: 'Certain death for one. Everyone will know it could be them',
        does: (v, _, card) =>
          withLog(
            {
              ...stir(without(v, card.who), -20, 10),
              deaths: { ...v.deaths, overboard: (v.deaths.overboard ?? 0) + 1 },
            },
            `Left ${nameOf(v, card.who)} to the sea`,
          ),
      },
    ],
  },
  omen: {
    title: 'Fire in the sky',
    text: () => 'A light falls out of the night and into the sea, a few miles off. Nobody sleeps after that.',
    odds: (v) => (outbound(v) && daysOut(v) > 4 ? 1 : 0),
    answers: [
      {
        label: 'Call it a good sign',
        gist: 'Works on people who trust you',
        does: (v, roll) =>
          heard(v, roll)
            ? withLog(stir(v, 3, -7), 'Called the light a good sign, and they took heart')
            : withLog(stir(v, -2, 9), 'Called the light a good sign. They looked away'),
      },
      {
        label: 'Admit you do not know',
        gist: 'Honest, and no comfort',
        does: (v) => withLog(stir(v, 4, 5), 'Admitted you had never seen the like'),
      },
    ],
  },
  stay: {
    title: 'One who would stay',
    text: ({ who }) => `${who} does not want to face the ocean again, and asks to be left here.`,
    answers: [
      {
        label: 'Let them stay',
        gist: 'One fewer to work the ship, and to feed',
        does: (v, _, card) =>
          withLog(stir(without(v, card.who), 2, 2), `${nameOf(v, card.who)} stayed behind by choice`),
      },
      {
        label: 'Persuade them to come',
        gist: 'You need every hand',
        does: (v, roll, card) =>
          withLog(
            stir(v, heard(v, roll) ? 8 : -20, heard(v, roll) ? -10 : 10, is(card.who)),
            heard(v, roll)
              ? `${nameOf(v, card.who)} will come, for your sake`
              : `${nameOf(v, card.who)} will come, and hates you for it`,
          ),
      },
    ],
  },
  demand: {
    title: 'They want to turn back',
    text: ({ who }, view) =>
      `${who} stands before you with ${Math.max(1, view.crew.filter(isAgainst).length - 1)} others. No threats yet. They want the ship turned round.`,
    answers: [
      {
        label: 'Ask for four more days',
        gist: 'They will hold you to it',
        does: (v) =>
          withLog(
            promise(stir(v, 6, -10), 'turn', 4),
            'Promised to turn back in four days if there is no land',
          ),
      },
      {
        label: 'Talk them round',
        gist: 'Works if you are trusted',
        does: (v, roll) =>
          heard(v, roll, 0.05)
            ? withLog(stir(v, 8, -20), 'Talked them round')
            : withLog(stir(v, -6, 4), 'Talked, and changed no minds'),
      },
      {
        label: 'Pay them',
        gist: 'Five ducats each',
        can: (v) => v.money >= bribe(v),
        does: (v) =>
          withLog(
            stir(stir({ ...v, money: v.money - bribe(v) }, 12, -8), 14, -8, (s) => s.want === 'money'),
            'Paid them to sail on',
          ),
      },
      {
        label: 'Lock up the leader',
        gist: 'May end it, or start something worse',
        does: (v, roll, card) =>
          heard(v, roll)
            ? withLog(
                stir(stir(v, -7, -14), -40, 0, is(card.who)),
                `${nameOf(v, card.who)} is in irons, and the rest have gone quiet`,
              )
            : withLog(stir(v, -16, 6), `Nobody would lay a hand on ${nameOf(v, card.who)}`),
      },
      {
        label: 'Turn back',
        gist: 'The search is over',
        does: (v) => withLog(turnedBack(v), 'Agreed to turn for home'),
      },
    ],
  },
  deadline: {
    title: 'The days are up',
    text: ({ who }) =>
      `You promised to turn back by now. There is no land. ${who} has not forgotten, and nor has anyone else.`,
    answers: [
      {
        label: 'Keep your word',
        gist: 'Turn for home',
        does: (v) => withLog(turnedBack(stir(v, 12, 0)), 'Kept your word, and turned for home'),
      },
      {
        label: 'Break it',
        gist: 'They will never believe you again',
        does: (v) =>
          withLog(
            { ...stir(v, -26, 10), unrest: 'demand', unrestSince: v.day },
            'Broke your word and sailed on',
          ),
      },
    ],
  },
  attempt: {
    title: 'Mutiny',
    text: ({ who }, view) => {
      const against = view.crew.filter(isAgainst).length;
      return `${who} has a knife, and ${against} of ${view.crew.length} stand against you. This is not a request.`;
    },
    answers: [
      { label: 'Stand and fight', gist: 'Those who trust you will stand with you', does: fight },
      {
        label: 'Give way',
        gist: 'Keep your life and the ship. The course is theirs',
        does: (v, roll) => {
          if (!v.found && !v.homebound) return withLog(turnedBack(v), 'Gave way. The ship turns for home');
          const text = 'They no longer needed you, and took the ship';
          return roll < 0.4
            ? withLog({ ...v, ended: { how: 'overthrown', text } }, text)
            : withLog({ ...stir(v, 6, -20), ration: 'full' }, 'Gave way, and shared out the food');
        },
      },
      {
        label: 'Offer everything you own',
        gist: 'All your money, and your share',
        can: (v) => v.money >= 20,
        does: (v, roll) =>
          roll < 0.35 + v.money / 250
            ? withLog(
                { ...stir(v, 16, -20), money: 0, unrest: 'muttering', unrestSince: v.day },
                'Bought your own ship back',
              )
            : fight({ ...v, money: 0 }, roll, { id: 'attempt' }),
      },
    ],
  },
};
export const CARD_IDS = Object.keys(CARDS) as readonly CardId[];

/** The cards about distance and birds follow from what is really happening, not from chance alone. */
const special = (v: Voyage): CardId | undefined => {
  const roll = (salt: number) => hash(v.seed, v.day, salt);
  if (v.ashore === 'new')
    return roll(SALT.card) < 0.07 && v.crew.length > 7 && !v.seen.includes('stay') ? 'stay' : undefined;
  const gap = (v.logged - v.told) / Math.max(1, v.logged);
  const sharp = v.crew.some((s) => s.skill === 'pilot' || s.skill === 'lookout');
  if (outbound(v) && v.logged > 500 && gap > 0.05 && roll(SALT.other) < gap * (sharp ? 0.16 : 0.03))
    return 'count';
  const near = outbound(v) && landAhead(v.truth) !== undefined;
  return near &&
    roll(SALT.birds) < (hasSkill(v, 'lookout') ? 0.45 : 0.25) &&
    !v.seen.slice(-3).includes('birds')
    ? 'birds'
    : undefined;
};

const GAP = 3;
/** Perhaps something happens today. */
export const deal = (v: Voyage): Voyage => {
  if (v.card || v.ended || v.crew.length < 3 || (v.ashore && v.ashore !== 'new')) return v;
  const roll = (salt: number, n = 0) => hash(v.seed, v.day, salt, n);
  const forced = special(v);
  if (!forced && (v.ashore || v.day - v.lastCard < GAP || roll(SALT.card) > 0.3)) return v;
  const pack = CARD_IDS.map(
    (id) => [id, v.seen.slice(-8).includes(id) ? 0 : (CARDS[id].odds?.(v) ?? 0)] as const,
  );
  const total = pack.reduce((sum, [, odds]) => sum + odds, 0);
  if (!forced && total <= 0) return v;
  let left = roll(SALT.cardKind) * total;
  const id =
    forced ??
    (pack.find(([, odds]) => {
      left -= odds;
      return left < 0;
    }) ?? pack[0])?.[0];
  if (!id) return v;
  const best = id === 'count' ? v.crew.filter((s) => s.skill === 'pilot' || s.skill === 'lookout') : [];
  const who = pick(best.length > 0 ? best : v.crew, roll(SALT.who)).id;
  const other = pick(v.crew.filter(but(who)), roll(SALT.who, 1)).id;
  return { ...v, card: { id, who, other }, lastCard: v.day, seen: [...v.seen, id] };
};

/** What a card says, for the screen. */
export const readCard = (
  view: Known,
):
  | {
      readonly title: string;
      readonly text: string;
      readonly answers: readonly { readonly label: string; readonly gist: string; readonly can: boolean }[];
    }
  | undefined => {
  if (!view.card) return undefined;
  const { title, text, answers } = CARDS[view.card.id];
  return {
    title,
    text: text({ who: nameOf(view, view.card.who), other: nameOf(view, view.card.other) }, view),
    answers: answers.map(({ label, gist, can }) => ({ label, gist, can: can?.(view) ?? true })),
  };
};

export const answer = (voyage: Voyage, option: number): Voyage | string => {
  const { card, ...rest } = voyage;
  if (!card) return 'There is nothing to answer';
  const chosen = CARDS[card.id].answers[option];
  if (!chosen) return 'That is not one of the answers';
  if (chosen.can && !chosen.can(voyage)) return 'You cannot do that now';
  return chosen.does(rest, hash(voyage.seed, voyage.day, SALT.answer), card);
};
