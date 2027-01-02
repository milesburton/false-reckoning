import { GOODS } from '../content/goods.ts';
import { PLACES } from '../content/places.ts';
import { portOf } from '../content/ports.ts';
import { SHIPS } from '../content/ships.ts';
import { companyOf } from './company.ts';
import { hasSkill } from './crew.ts';
import type { Known } from './known.ts';
import { landAhead } from './land.ts';
import { withLog } from './log.ts';
import { averageTrust, followers, isAgainst, ringleader, stir, touch } from './mood.ts';
import { isFog, milesSeen } from './murk.ts';
import { turnedBack } from './mutiny.ts';
import { clamp, hash, pick } from './random.ts';
import { compareCounts, doubt, SIGHT, takeSight } from './reckoning.ts';
import { SALT } from './salts.ts';
import { roomLeft } from './ship.ts';
import { seenAshore } from './shores.ts';
import { pointOf } from './sphere.ts';
import { addStores, amountOf, removeStores } from './stores.ts';
import { feuds, friendsOf, tied, untied } from './ties.ts';
import type { Card, Pledge, Sailor, Voyage } from './types.ts';
import { windAt } from './winds.ts';

export type CardId =
  | 'weed'
  | 'birds'
  | 'cloud'
  | 'theft'
  | 'quarrel'
  | 'bad-blood'
  | 'peacemaker'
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
  | 'needle'
  | 'rolling'
  | 'village'
  | 'trade'
  | 'captives'
  | 'surf'
  | 'aground'
  | 'lots'
  | 'barrel'
  | 'ballast'
  | 'arrest'
  | 'tears'
  | 'rudder'
  | 'stick'
  | 'compare'
  | 'reward'
  | 'bargain'
  | 'worms'
  | 'mermaids'
  | 'shark'
  | 'split'
  | 'ice-island'
  | 'fogbound'
  | 'cod'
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
  readonly text: (
    people: People,
    view: Pick<Known, 'told' | 'logged' | 'crew' | 'ties' | 'card' | 'port'>,
  ) => string;
  /** How likely it is today beside the others. Nothing means it is never drawn by chance. */
  readonly odds?: (v: Voyage) => number;
  /** Who it is about, when that is not anybody at all. */
  readonly about?: (v: Voyage, roll: number) => readonly [number, number] | undefined;
  readonly answers: readonly Answer[];
}

const outbound = (v: Voyage): boolean => !v.found && !v.homebound && v.called.length > 1;
/** Waters warm enough for swimming, weed, steady winds and sharks. */
const warm = (v: Voyage): boolean => v.truth[0] < 42;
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
/** Fresh food, as much as there is room for. */
const fresh = (v: Voyage, crates: number): Voyage => {
  const amount = Math.min(crates, Math.floor(roomLeft(v) / GOODS['fresh-food'].tonnes));
  return amount > 0 ? { ...v, stores: addStores(v.stores, { good: 'fresh-food', amount, day: v.day }) } : v;
};
const nameOf = (v: Pick<Voyage, 'crew'>, id: number | undefined): string =>
  v.crew.find(is(id))?.name ?? 'Somebody';
/** People listen to a captain they trust. */
const heard = (v: Voyage, roll: number, ease = 0): boolean => roll < averageTrust(v) / 100 + ease;
const truthOut = (v: Voyage): Voyage => ({ ...v, told: v.logged, tale: 'true' });
const round = (n: number): number => Math.round(n / 10) * 10;
const FINE = 15;
const BRIBE = 5;
const REWARD = 6;
const bribe = (v: Pick<Voyage, 'crew'>): number => BRIBE * v.crew.length;

/** What the sea is like where she really is. */
const iceBy = (v: Voyage): boolean => v.truth[0] > 42 && companyOf(v).some((seen) => seen.kind === 'ice');
const inFog = (v: Voyage): boolean => {
  const date = v.leaves + v.day;
  return v.truth[0] > 42 && isFog(milesSeen(v.seed, date, v.truth, windAt(v, date, v.truth)));
};
/** The shallow water off Newfoundland, by the sea bed of today. */
const onTheBanks = ({ truth: [lat, lon] }: Voyage): boolean =>
  lat > 43 && lat < 50.5 && lon > -56 && lon < -48.5;

/** Somebody still loyal who is a friend of whoever is angriest. */
const goBetween = (v: Voyage): readonly [number, number] | undefined => {
  const leader = ringleader(v);
  const friend = friendsOf(v, leader?.id).find((s) => !isAgainst(s));
  return leader && friend ? [friend.id, leader.id] : undefined;
};

/** Blows if it comes to it. Those who trust you stand with you; the rest against. */
const fight = (v: Voyage, roll: number, card: Card): Voyage => {
  const against = followers(v, card.who);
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
    odds: (v) => (outbound(v) && daysOut(v) > 8 && warm(v) ? 2 : 0),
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
    answers: [
      {
        label: 'Steer for it',
        gist: 'Everyone cheers, for now',
        does: (v, _, card) =>
          withLog(
            { ...touch(stir(v, 2, 7), card.who, 6, 0), course: 225 },
            'By morning the land was a bank of cloud',
          ),
      },
      {
        label: 'Call it a cloud',
        gist: `Spares them false hope, but shames the one who called`,
        does: (v, _, card) =>
          withLog(
            touch(stir(v, 1, 3), card.who, -14, 0),
            `It was a cloud. ${nameOf(v, card.who)} will not forget being doubted`,
          ),
      },
    ],
  },
  theft: {
    title: 'A thief',
    text: ({ who }) => `${who} has been caught in the hold at night with a pocket full of biscuit.`,
    odds: (v) => (daysOut(v) > 5 ? 1 : 0) + (v.ration === 'full' ? 0 : 2),
    answers: [
      {
        label: 'Punish them before everyone',
        gist: 'Order is kept, by fear',
        does: (v, _, card) =>
          withLog(
            touch(stir(hurt(v, card.who, 15), 1, 4), card.who, -28, 8),
            `${nameOf(v, card.who)} was punished`,
          ),
      },
      {
        label: 'Stop their wine',
        gist: 'Mild. Some will think you soft',
        does: (v, _, card) =>
          withLog(touch(stir(v, -2, 0), card.who, -6, 0), `${nameOf(v, card.who)} goes without wine`),
      },
      {
        label: 'Forgive them',
        gist: 'One loyal friend. The rest may not like it',
        does: (v, _, card) =>
          withLog(touch(stir(v, -6, 0, but(card.who)), card.who, 25, 0), `Forgave ${nameOf(v, card.who)}`),
      },
    ],
  },
  quarrel: {
    title: 'Knives drawn',
    text: ({ who, other }) =>
      `${who} and ${other} have come to blows, and each blames the other. Both want you to judge.`,
    odds: (v) => (daysOut(v) > 4 ? 1.3 + 0.6 * feuds(v).length : 0),
    about: (v, roll) => (roll < 0.7 && feuds(v).length > 0 ? pick(feuds(v), roll / 0.7) : undefined),
    answers: [
      {
        label: 'Take the first one’s side',
        gist: 'Wins one, loses the other, and they stay enemies',
        does: (v, _, card) =>
          withLog(
            tied(touch(touch(v, card.who, 14, 0), card.other, -22, 0), card.who, card.other, 'grudge'),
            `Judged for ${nameOf(v, card.who)}`,
          ),
      },
      {
        label: 'Take the second one’s side',
        gist: 'Wins one, loses the other, and they stay enemies',
        does: (v, _, card) =>
          withLog(
            tied(touch(touch(v, card.other, 14, 0), card.who, -22, 0), card.who, card.other, 'grudge'),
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
      {
        label: 'Make them shake hands',
        gist: 'Works if they respect you. If not, they stay enemies',
        does: (v, roll, card) =>
          heard(v, roll, -0.05)
            ? withLog(stir(untied(v, card.who, card.other), 3, 0), 'They shook hands, and seemed to mean it')
            : withLog(
                tied(stir(v, -4, 0), card.who, card.other, 'grudge'),
                'They shook hands, and it meant nothing',
              ),
      },
    ],
  },
  'bad-blood': {
    title: 'The same watch',
    text: ({ who, other }) =>
      `${who} and ${other} hate each other, and the watch list has put them together every night this week.`,
    odds: (v) => (daysOut(v) > 2 && feuds(v).length > 0 ? 1.8 : 0),
    about: (v, roll) => (feuds(v).length > 0 ? pick(feuds(v), roll) : undefined),
    answers: [
      {
        label: 'Keep them apart',
        gist: 'The others must cover for them',
        does: (v, _, card) =>
          withLog(
            stir(v, -2, 0, (s) => s.id !== card.who && s.id !== card.other),
            `Kept ${nameOf(v, card.who)} and ${nameOf(v, card.other)} on different watches`,
          ),
      },
      {
        label: 'Leave them together',
        gist: 'They may come to respect each other, or come to blows',
        does: (v, roll, card) =>
          roll < 0.45
            ? withLog(
                tied(v, card.who, card.other, 'friends'),
                `${nameOf(v, card.who)} and ${nameOf(v, card.other)} came off watch laughing. They are friends now`,
              )
            : withLog(
                stir(hurt(v, card.other, 25), -7, 3, (s) => s.id === card.who || s.id === card.other),
                `They fought in the dark, and ${nameOf(v, card.other)} came off worse`,
              ),
      },
    ],
  },
  peacemaker: {
    title: 'A word from a friend',
    text: ({ who, other }) =>
      `${other} is stirring up the rest. ${who}, who is a friend to you both, offers to talk them out of it.`,
    about: (v) => goBetween(v),
    answers: [
      {
        label: 'Let them try',
        gist: 'The more they trust you, the better it goes. They may be won over instead',
        does: (v, roll, card) =>
          roll < (v.crew.find(is(card.who))?.trust ?? 0) / 100 + 0.1
            ? withLog(
                stir(touch(v, card.other, 16, -24), 2, -5),
                `${nameOf(v, card.who)} talked ${nameOf(v, card.other)} round`,
              )
            : withLog(
                stir(v, -14, 14, is(card.who)),
                `${nameOf(v, card.other)} won ${nameOf(v, card.who)} over instead`,
              ),
      },
      {
        label: 'Speak to the troublemaker yourself',
        gist: 'Works if you are trusted',
        does: (v, roll, card) =>
          heard(v, roll)
            ? withLog(touch(v, card.other, 12, -14), `${nameOf(v, card.other)} heard you out`)
            : withLog(touch(v, card.other, -10, 4), `${nameOf(v, card.other)} would not listen`),
      },
    ],
  },
  sick: {
    title: 'A bad night',
    text: ({ who }) => `${who} is shaking with fever and asks for wine and a dry place to lie: your cabin.`,
    odds: (v) => (daysOut(v) > 3 ? 0.8 : 0),
    answers: [
      {
        label: 'Give up your cabin',
        gist: 'Everyone will hear of it',
        does: (v, _, card) =>
          withLog(
            touch(stir(v, 4, 0), card.who, 18, -6),
            `${nameOf(v, card.who)} slept in your cabin and is mending`,
          ),
      },
      {
        label: 'No favours',
        gist: 'The same for all. They may get worse',
        does: (v, _, card) =>
          withLog(
            touch(
              {
                ...v,
                crew: v.crew.map((s) => (s.id === card.who ? { ...s, fever: Math.max(s.fever, 6) } : s)),
              },
              card.who,
              -16,
              6,
            ),
            `${nameOf(v, card.who)} is worse`,
          ),
      },
    ],
  },
  swim: {
    title: 'A sea like a river',
    text: () => 'There is hardly a breath of wind and the water is as smooth as glass. They ask to swim.',
    odds: (v) => (daysOut(v) > 3 && warm(v) ? 0.9 : 0),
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
            ? withLog(touch(v, card.who, -18, 0), `They believed you, not ${nameOf(v, card.who)}`)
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
    odds: (v) => (outbound(v) && daysOut(v) > 7 && warm(v) ? 2 : 0),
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
        does: (v, _, card) => withLog(touch(stir(v, -4, 5), card.who, -12, 0), 'Sent them back to work'),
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
    answers: [
      {
        label: 'Turn the ship',
        gist: 'Risks the sails. You may still be too late',
        does: (v, roll, card) => {
          const back = { ...v, sails: clamp(v.sails - 9, 5, 100) };
          return roll < (hasSkill(v, 'lookout') ? 0.85 : 0.6)
            ? withLog(touch(stir(back, 10, -3), card.who, 25, 0), `Pulled ${nameOf(v, card.who)} out alive`)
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
            touch(v, card.who, heard(v, roll) ? 8 : -20, heard(v, roll) ? -10 : 10),
            heard(v, roll)
              ? `${nameOf(v, card.who)} will come, for your sake`
              : `${nameOf(v, card.who)} will come, and hates you for it`,
          ),
      },
    ],
  },
  needle: {
    title: 'The needle turns',
    text: ({ who }) =>
      `${who} has looked at the compass and the North Star together. They no longer agree. If the needle cannot be trusted out here, what can?`,
    odds: (v) => (outbound(v) && v.reckoning.at[1] < -28 ? 1.6 : 0),
    answers: [
      {
        label: 'Say it is the star that moves',
        gist: 'Works if they trust you, more so with a pilot to agree',
        does: (v, roll) =>
          heard(v, roll, hasSkill(v, 'pilot') ? 0.2 : 0)
            ? withLog(stir(v, 3, -8), 'Told them it is the star that moves, not the needle. They believed it')
            : withLog(stir(v, -3, 8), 'Told them it is the star that moves. Nobody believed it'),
      },
      {
        label: 'Look again at dawn',
        gist: 'A worried night, then something they can see for themselves',
        does: (v) => withLog(stir(v, 2, -2), 'Looked again at dawn, and the needle agreed with the star'),
      },
      {
        label: 'Admit you cannot explain it',
        gist: 'Honest, and no comfort',
        does: (v) => withLog(stir(v, 4, 7), 'Admitted that nobody can explain the needle'),
      },
    ],
  },
  rolling: {
    title: 'Too rough to measure',
    text: () =>
      'The star is there, but the ship rolls so hard that nobody can hold the quadrant on it. It is a long time since you were sure how far north you are.',
    odds: (v) =>
      !v.ashore && doubt(v.reckoning).north > 1.2 * (hasSkill(v, 'pilot') ? SIGHT.pilot : SIGHT.others)
        ? 1.4
        : 0,
    answers: [
      {
        label: 'Keep trying all night',
        gist: 'Wears everyone out. A pilot is far more likely to manage it',
        does: (v, roll) => {
          const tired = {
            ...v,
            crew: v.crew.map((s) => ({ ...s, health: clamp(s.health - 4, 5, 100) })),
          };
          return roll < (hasSkill(v, 'pilot') ? 0.8 : 0.45)
            ? withLog(
                { ...tired, reckoning: takeSight(v.reckoning, v.truth, v.seed, v.day, hasSkill(v, 'pilot')) },
                'Caught the star between two waves, just before dawn',
              )
            : withLog(tired, 'Tried all night to measure the star, and could not');
        },
      },
      {
        label: 'Leave it for a calmer night',
        gist: 'Costs nothing, and tells you nothing',
        does: (v) => withLog(v, 'Too rough to measure the star'),
      },
    ],
  },
  village: {
    title: 'An empty village',
    text: () =>
      'The fires are still warm and there is food in the houses, but everyone has gone into the trees. They are afraid of you.',
    answers: [
      {
        label: 'Touch nothing, and leave a gift',
        gist: 'Costs 3 ducats’ worth of beads and small bells',
        can: (v) => v.money >= 3,
        does: (v) =>
          withLog(
            fresh(stir({ ...v, money: v.money - 3 }, 3, -4), 2),
            'Left beads and bells, and touched nothing. In the morning there was food beside the boats',
          ),
      },
      {
        label: 'Go back to the beach and wait',
        gist: 'Costs nothing. They may come, or not',
        does: (v, roll) =>
          roll < 0.5
            ? withLog(
                fresh(stir(v, 2, -3), 1),
                'Waited on the beach until a few people came down to look at us',
              )
            : withLog(v, 'Waited on the beach. Nobody came'),
      },
      {
        label: 'Take the food',
        gist: 'It is theirs. Nobody on these shores will come near you again',
        does: (v) =>
          withLog(
            { ...fresh(stir(v, -4, 4), 4), wronged: true },
            'Took food from the empty houses. We are not welcome here now',
          ),
      },
    ],
  },
  trade: {
    title: 'Trading on the beach',
    text: () =>
      'People have come down to the water with things to exchange. They are more curious about you than about anything you own.',
    answers: [
      {
        label: 'Offer beads, bells and red caps',
        gist: 'Costs 4 ducats if they want them. They may not',
        can: (v) => v.money >= 4,
        does: (v, roll) =>
          roll < 0.75
            ? withLog(
                fresh(stir({ ...v, money: v.money - 4 }, 4, -4), 4),
                'Exchanged bells and beads for food, and everyone thought they had the better of it',
              )
            : withLog(stir(v, 1, -2), 'They looked at our goods, laughed, and gave them back'),
      },
      {
        label: 'Ask only where to find good water',
        gist: 'Fills two casks',
        does: (v) =>
          withLog(
            roomLeft(v) >= 0.5
              ? { ...v, stores: addStores(v.stores, { good: 'water', amount: 2, day: v.day }) }
              : v,
            'They showed us a stream, and helped to roll the casks',
          ),
      },
    ],
  },
  captives: {
    title: 'Something to show at court',
    text: ({ who }) =>
      `${who} says nobody at home will believe you, and that you should take some of the people here back with you, willing or not.`,
    answers: [
      {
        label: 'No. That is stealing people',
        gist: 'Say why, before everyone. Those here for money will not like it',
        does: (v, roll) =>
          heard(v, roll, 0.15)
            ? withLog(
                stir(stir(v, 4, 0), -9, 0, (s) => s.want === 'money'),
                'Refused to take anyone from their home, and most aboard agreed',
              )
            : withLog(
                stir(stir(v, -3, 0), -9, 0, (s) => s.want === 'money'),
                'Refused to take anyone from their home. There was grumbling',
              ),
      },
      {
        label: 'No, and put a guard on the boats',
        gist: 'So that nobody tries it in the night. It shows you do not trust them',
        does: (v, _, card) =>
          withLog(
            touch(stir(v, -2, 0), card.who, -10, 0),
            'Refused to take anyone from their home, and put a guard on the boats',
          ),
      },
    ],
  },
  surf: {
    title: 'A sailor in the surf',
    text: ({ who }) =>
      `${who} was swimming ashore with gifts when a wave threw them on to the beach. Strangers have picked them up, half drowned, and are carrying them towards a great fire.`,
    answers: [
      {
        label: 'Wait and watch',
        gist: 'They may be helping. Your people fear the worst',
        does: (v, _, card) =>
          withLog(
            touch(stir(v, 5, -9), card.who, 10, 0),
            `They warmed ${nameOf(v, card.who)} by the fire, then walked them back to the sea and embraced them`,
          ),
      },
      {
        label: 'Row in with weapons',
        gist: 'Brings them back at once, and frightens everybody',
        does: (v, _, card) =>
          withLog(
            { ...stir(v, -1, 5), wronged: true },
            `Rowed in armed. The people had only been warming ${nameOf(v, card.who)}. They ran, and will not come back`,
          ),
      },
    ],
  },
  aground: {
    title: 'A new coast, at night',
    text: () =>
      'The sea is like glass, everyone is asleep, and a boy has the tiller. Somewhere ahead in the dark you can hear surf.',
    answers: [
      {
        label: 'Anchor until morning',
        gist: 'Safe, and slow. They have waited a long time for this',
        does: (v) => withLog(stir(v, -2, 0), 'Anchored until there was light to see by'),
      },
      {
        label: 'Creep in',
        gist: 'There may be sandbanks',
        does: (v, roll) => {
          if (roll > 0.45)
            return withLog(stir(v, 4, -3), 'Crept in by night, and found a good beach at dawn');
          const struck = { ...v, hull: clamp(v.hull - 22, 5, 100) };
          return v.wronged || seenAshore(v).quiet
            ? withLog(
                use(use(stir(struck, -8, 10), 'water', 3), 'biscuit', 2),
                'Struck a sandbank, and threw stores overboard to float her off',
              )
            : withLog(
                stir(struck, -5, 2),
                'Struck a sandbank. People came out in canoes, and saved everything aboard',
              );
        },
      },
    ],
  },
  lots: {
    title: 'Nobody expects to live',
    text: () =>
      'The waves break over her from both sides. They want to draw lots, with a marked chickpea in a cap, for who will go on a pilgrimage if you are saved.',
    answers: [
      {
        label: 'Draw lots, and draw first',
        gist: 'Heartens everyone, while nobody is at the pumps',
        does: (v) =>
          withLog(
            { ...stir(v, 5, -14), hull: clamp(v.hull - 5, 5, 100) },
            'Drew lots for a pilgrimage. The marked chickpea came to you',
          ),
      },
      {
        label: 'Everyone back to work',
        gist: 'Better for the ship than for the people',
        does: (v) => withLog(stir(v, -4, 7), 'Kept everyone at work through the storm'),
      },
    ],
  },
  barrel: {
    title: 'If she goes down',
    text: () =>
      'If the ship is lost tonight, everything you found is lost with her. There is time to copy part of your chart, wrap it in waxed cloth, and seal it in a barrel.',
    answers: [
      {
        label: 'Throw it into the sea',
        gist: 'Costs a cask. If you are lost, the next captain may have half your coast',
        can: holds('water', 1),
        does: (v) =>
          withLog(
            { ...use(v, 'water', 1), barrel: true },
            'Threw a barrel overboard, and told nobody what was in it',
          ),
      },
      {
        label: 'Keep the cask',
        gist: 'You mean to bring the chart home yourself',
        does: (v) => withLog(v, 'Kept the chart aboard'),
      },
    ],
  },
  ballast: {
    title: 'Too light to stand up',
    text: () =>
      'You have eaten and drunk so much of what was in the hold that the ship lies over in every gust, and is slow to come up.',
    answers: [
      {
        label: 'Fill the empty casks from the sea',
        gist: 'Hard, wet work for everyone',
        does: (v) =>
          withLog(
            {
              ...stir(v, 2, -4),
              crew: stir(v, 2, -4).crew.map((s) => ({ ...s, health: clamp(s.health - 5, 5, 100) })),
            },
            'Filled the empty casks with sea water, and she stood up straighter',
          ),
      },
      {
        label: 'Run before the wind',
        gist: 'Spares the people, and strains the ship',
        does: (v) =>
          withLog(
            { ...stir(v, 0, 5), hull: clamp(v.hull - 9, 5, 100) },
            'Ran before the wind until it eased',
          ),
      },
    ],
  },
  arrest: {
    title: 'A cold welcome',
    text: () =>
      'This island belongs to Portugal. Half your people went ashore to give thanks for their lives, and the captain of the island has locked them up.',
    answers: [
      {
        label: 'Show your letters from the Queen',
        gist: 'He may be impressed. If not, it will cost you',
        does: (v, roll) =>
          roll < 0.65
            ? withLog(stir(v, 5, -4), 'Showed him your letters, and he let everyone go')
            : withLog(
                stir({ ...v, money: Math.max(0, v.money - FINE) }, 1, 3),
                'He laughed at your letters, took what money he liked, and let everyone go',
              ),
      },
      {
        label: 'Pay what he asks',
        gist: `${FINE} ducats`,
        can: (v) => v.money >= FINE,
        does: (v) => withLog(stir({ ...v, money: v.money - FINE }, 4, -2), 'Paid, and everyone was let go'),
      },
    ],
  },
  tears: {
    title: 'The last of the land',
    text: ({ who }) =>
      `The last hill has gone under the sea behind you. ${who} is weeping, and is not the only one. They do not know when they will see land again.`,
    odds: (v) => (outbound(v) && daysOut(v) <= 4 && !v.seen.includes('tears') ? 5 : 0),
    answers: [
      {
        label: 'Talk of the land and riches ahead',
        gist: 'Comforts them now, those here for money most. They will expect it within a month',
        does: (v) =>
          withLog(
            stir(promise(stir(v, 1, -9), 'land', 30), 6, 0, (s) => s.want === 'money'),
            'Promised them land and riches, and they dried their eyes',
          ),
      },
      {
        label: 'Let them look back until it is gone',
        gist: 'A little kindness, and no promises',
        does: (v) => withLog(stir(v, 3, -3), 'Let everyone stand at the stern until the land was gone'),
      },
    ],
  },
  rudder: {
    title: 'The rudder is off',
    text: ({ who }, view) =>
      `The rudder has come off its hinges, and it looks as if somebody helped it. ${who} has been saying since ${PLACES[portOf(view)].name} that this voyage is madness.`,
    odds: (v) =>
      !v.found && v.called.length === 1 && daysOut(v) > 1 && !v.seen.includes('rudder') ? 1.5 : 0,
    answers: [
      {
        label: 'Mend it, and call it bad luck',
        gist: 'Costs one timber, and accuses nobody',
        can: holds('timber', 1),
        does: (v) => withLog(stir(use(v, 'timber', 1), 2, -1), 'Mended the rudder, and blamed the sea'),
      },
      {
        label: 'Lash it with rope',
        gist: 'Costs nothing, and strains the stern',
        does: (v) =>
          withLog({ ...v, hull: clamp(v.hull - 7, 5, 100) }, 'Lashed the rudder with rope. It will serve'),
      },
      {
        label: 'Accuse the one who grumbled',
        gist: 'You may be right. If not, they will not forgive it',
        does: (v, roll, card) => {
          const mended = { ...v, hull: clamp(v.hull - 7, 5, 100) };
          return roll < 0.5
            ? withLog(
                touch(stir(mended, 3, 2), card.who, -6, -8),
                `${nameOf(v, card.who)} owned up before everyone, and lashed it back in place`,
              )
            : withLog(
                touch(stir(mended, -3, 2), card.who, -24, 4),
                `${nameOf(v, card.who)} swore it was nothing but rotten wood, and it was`,
              );
        },
      },
    ],
  },
  stick: {
    title: 'A carved stick',
    text: ({ who }) =>
      `${who} has fished a stick out of the water. Somebody has cut it with a tool. A branch floats beside it, with berries still on it.`,
    answers: [
      {
        label: 'Say that land is days away',
        gist: 'They will rejoice, and expect it within five days',
        does: (v) =>
          withLog(
            promise(stir(v, 4, -17), 'land', 5),
            'Passed the stick from hand to hand, and told them land is days away',
          ),
      },
      {
        label: 'Let them judge for themselves',
        gist: 'They can see what it is. You promise nothing',
        does: (v) => withLog(stir(v, 3, -10), 'Passed the stick from hand to hand. Everybody breathed again'),
      },
    ],
  },
  compare: {
    title: 'No two counts agree',
    text: ({ who }) =>
      `${who} has kept a count of the distance too, and it does not match yours. Others have their own, and they want every count laid on the table.`,
    odds: (v) =>
      !v.ashore && v.called.length > 1 && doubt(v.reckoning).east > 150 && !v.seen.includes('compare')
        ? 1.8
        : 0,
    about: (v, roll) => {
      const pilot = v.crew.find((s) => s.skill === 'pilot');
      const other = pilot && pick(v.crew.filter(but(pilot.id)), roll);
      return pilot && other ? [pilot.id, other.id] : undefined;
    },
    answers: [
      {
        label: 'Lay them side by side',
        gist: 'You will be surer how far west you are. They will see the true distance, and any lie in it',
        does: (v) => {
          const lied = v.told < v.logged * 0.95;
          const open = { ...v, reckoning: compareCounts(v.reckoning, v.truth, v.seed, v.day) };
          return lied
            ? withLog(
                truthOut(stir(open, v.found ? 0 : -8, v.found ? -2 : 5)),
                'Compared every count aboard. Everyone saw that yours was false',
              )
            : withLog(stir(open, 3, -2), 'Compared every count aboard, and settled on one between them');
        },
      },
      {
        label: 'Keep yours to yourself',
        gist: 'They will wonder what you are hiding',
        does: (v, _, card) =>
          withLog(touch(stir(v, -1, 0), card.who, -5, 0), 'Would not show anyone your count'),
      },
    ],
  },
  reward: {
    title: 'Who saw it first',
    text: ({ who }) =>
      `You promised a reward to whoever first saw land. ${who} called out in the night, and everyone heard. But you thought you saw a light hours before, like a candle rising and falling, and told almost nobody.`,
    about: (v, roll) => {
      const sharp = v.crew.find((s) => s.skill === 'lookout') ?? pick(v.crew, roll);
      const other = pick(v.crew.filter(but(sharp.id)), roll);
      return [sharp.id, other.id];
    },
    answers: [
      {
        label: 'Pay the one who called out',
        gist: `${REWARD} ducats`,
        can: (v) => v.money >= REWARD,
        does: (v, _, card) =>
          withLog(
            touch(stir({ ...v, money: v.money - REWARD }, 4, -2), card.who, 18, -4),
            `Paid ${nameOf(v, card.who)} for seeing land first`,
          ),
      },
      {
        label: 'Promise it once you are home',
        gist: 'Costs nothing now. They may not believe you',
        does: (v, roll, card) =>
          heard(v, roll, 0.1)
            ? withLog(touch(v, card.who, 8, 0), `${nameOf(v, card.who)} will wait for the reward`)
            : withLog(touch(stir(v, -3, 0), card.who, -10, 0), 'They have heard promises before'),
      },
      {
        label: 'Claim it for yourself',
        gist: 'You did see a light. Everyone will remember it',
        does: (v, _, card) =>
          withLog(
            stir(touch(stir(v, -8, 0), card.who, -24, 0), -6, 0, (s) => s.want === 'glory'),
            `Claimed the reward yourself. ${nameOf(v, card.who)} said nothing, and nor did anyone else`,
          ),
      },
    ],
  },
  bargain: {
    title: 'A bad bargain',
    text: ({ who }) =>
      `${who} and some others are giving people broken glass and bits of crockery, and taking all the cotton and food they can carry.`,
    answers: [
      {
        label: 'Stop it, and pay a fair price',
        gist: 'Costs 3 ducats’ worth of goods. Those here for money will grumble',
        can: (v) => v.money >= 3,
        does: (v) =>
          withLog(
            fresh(
              stir(stir({ ...v, money: v.money - 3 }, 3, -2), -6, 0, (s) => s.want === 'money'),
              3,
            ),
            'Stopped the cheating and paid a fair price. They brought more food',
          ),
      },
      {
        label: 'Forbid all trade',
        gist: 'Nobody is cheated, and nobody is pleased',
        does: (v) => withLog(stir(v, -3, 0), 'Forbade anyone to trade'),
      },
      {
        label: 'Look the other way',
        gist: 'Your people are happy. The people here may not be for long',
        does: (v, roll) => {
          const glad = fresh(
            stir(stir(v, 1, 0), 7, 0, (s) => s.want === 'money'),
            2,
          );
          return roll < 0.5
            ? withLog(glad, 'Let them trade rubbish for food. You are not proud of it')
            : withLog(
                { ...glad, wronged: true },
                'They saw that they were being cheated, and left. They will not come back',
              );
        },
      },
    ],
  },
  worms: {
    title: 'Worms in the hull',
    text: () =>
      'The water here is warm and still, and full of shipworm. Below the waterline you can push a finger into the planks.',
    answers: [
      {
        label: 'Haul her over and scrape her',
        gist: 'Hard work for everyone, just when they hoped to rest',
        does: (v) =>
          withLog(
            {
              ...stir(v, -1, 0),
              hull: clamp(v.hull + 5, 5, 100),
              crew: stir(v, -1, 0).crew.map((s) => ({ ...s, health: clamp(s.health - 5, 5, 100) })),
            },
            'Hauled her over on the beach, scraped off the worms, and tarred her',
          ),
      },
      {
        label: 'Patch the worst of it',
        gist: 'Costs one timber',
        can: holds('timber', 1),
        does: (v) =>
          withLog({ ...use(v, 'timber', 1), hull: clamp(v.hull - 3, 5, 100) }, 'Patched the worst planks'),
      },
      {
        label: 'Leave it',
        gist: 'It is a long way home in a rotten hull',
        does: (v) => withLog({ ...v, hull: clamp(v.hull - 15, 5, 100) }, 'Left the worms to their work'),
      },
    ],
  },
  mermaids: {
    title: 'Mermaids',
    text: ({ who }) =>
      `Three heads rise out of the water near the shore, and look at you. ${who} says they are mermaids. They are not as beautiful as they are painted.`,
    answers: [
      {
        label: 'Agree that they are mermaids',
        gist: 'A story to take home. Some will think it bad luck',
        does: (v, roll) =>
          roll < 0.7
            ? withLog(stir(v, 4, -4), 'Saw three mermaids. Everyone will tell this story at home')
            : withLog(stir(v, 1, 4), 'Saw three mermaids. Some say it means a wreck'),
      },
      {
        label: 'Say they are some kind of sea cow',
        gist: 'True, and disappointing',
        does: (v) => withLog(stir(v, 1, -2), 'Saw three large sea beasts, eating weed'),
      },
    ],
  },
  shark: {
    title: 'A very large shark',
    text: () =>
      'A shark longer than the boat has been following the ship since dawn. They are tired of old biscuit, and looking at it as hard as it looks at them.',
    odds: (v) =>
      v.found && !v.ashore && !v.sight && warm(v) && !v.seen.includes('shark')
        ? v.ration === 'full'
          ? 1.2
          : 2.4
        : 0,
    answers: [
      {
        label: 'Hook it',
        gist: 'Fresh food for days, if nobody is hurt',
        does: (v, roll, card) => {
          const eaten = fresh(stir(v, 5, -4), 2);
          return roll < 0.2
            ? withLog(
                hurt(eaten, card.who, 25),
                `Killed the shark and ate it, but its tail caught ${nameOf(v, card.who)}`,
              )
            : withLog(eaten, 'Killed the shark and ate it. It was very welcome');
        },
      },
      {
        label: 'Leave it alone',
        gist: 'Safe. They will think of it at every meal',
        does: (v) => withLog(stir(v, -3, 1), 'Left the shark alone. By night it had gone'),
      },
    ],
  },
  split: {
    title: 'Every sail split',
    text: () =>
      'A squall comes out of the dark and splits every sail she is carrying. She is rolling, and will not answer the helm.',
    answers: [
      {
        label: 'Set the spare canvas',
        gist: 'Costs one canvas, and a dangerous hour aloft',
        can: holds('canvas', 1),
        does: (v, roll, card) => {
          const set = { ...use(v, 'canvas', 1), sails: clamp(v.sails - 4, 5, 100) };
          return roll < 0.2
            ? withLog(
                hurt(stir(set, 3, 0), card.who, 25),
                `Set the spare canvas. ${nameOf(v, card.who)} fell from the yard, and lived`,
              )
            : withLog(stir(set, 3, -4), 'Set the spare canvas, and she answered the helm again');
        },
      },
      {
        label: 'Run with no sail at all',
        gist: 'Nobody climbs. The sails will need a great deal of mending',
        does: (v) =>
          withLog(
            { ...stir(v, 0, 4), sails: clamp(v.sails - 16, 5, 100), hull: clamp(v.hull - 3, 5, 100) },
            'Ran all night with no sail set',
          ),
      },
    ],
  },
  'ice-island': {
    title: 'An island of ice',
    text: ({ who }) =>
      `A white hill stands out of the sea ahead, and the air coming off it is as cold as winter. ${who} has never seen so much ice, and asks how much more of it there is in the dark.`,
    odds: (v) => (!v.ashore && !v.seen.includes('ice-island') && iceBy(v) ? 6 : 0),
    answers: [
      {
        label: 'Double the watch and keep well off',
        gist: 'Safe. Nobody gets much sleep',
        does: (v) =>
          withLog(
            {
              ...stir(v, 2, -5),
              crew: stir(v, 2, -5).crew.map((s) => ({ ...s, health: clamp(s.health - 3, 5, 100) })),
            },
            'Doubled the watch, and kept well away from the ice',
          ),
      },
      {
        label: 'Go close, and let them look',
        gist: 'A wonder to tell of at home. Ice breaks without warning',
        does: (v, roll) =>
          roll < 0.7
            ? withLog(
                stir(v, 6, -9),
                'Sailed close by the ice. It was blue underneath, and everybody fell silent',
              )
            : withLog(
                { ...stir(v, -5, 9), hull: clamp(v.hull - 14, 5, 100) },
                'A piece of the ice broke away beside us, and struck the ship',
              ),
      },
      {
        label: 'Hold this course',
        gist: 'Loses nothing, and frightens them',
        does: (v) => withLog(stir(v, -3, 8), 'Held the course, with ice on both sides'),
      },
    ],
  },
  fogbound: {
    title: 'Fog',
    text: ({ who }) =>
      `You cannot see the bow from the stern. Everything drips. ${who} thinks there are waves breaking, and nobody else can hear them.`,
    odds: (v) => (!v.ashore && daysOut(v) > 2 && !v.seen.includes('fogbound') && inFog(v) ? 6 : 0),
    answers: [
      {
        label: 'Stop her, and listen',
        gist: 'Calms everyone. It is a day of food and water for nothing',
        does: (v) =>
          withLog(
            use(use(stir(v, 4, -7), 'water', 1), 'biscuit', 1),
            'Lay still in the fog and listened. There was nothing there',
          ),
      },
      {
        label: 'Creep on, with somebody in the bow',
        gist: 'Good for the one you choose, if they trust you',
        does: (v, roll, card) =>
          heard(v, roll, 0.15)
            ? withLog(
                touch(stir(v, 2, -2), card.who, 8, -4),
                `${nameOf(v, card.who)} stood in the bow and called out all day`,
              )
            : withLog(stir(v, -2, 7), 'Crept on through the fog. Everybody heard something different'),
      },
    ],
  },
  cod: {
    title: 'A sea full of fish',
    text: ({ who }) =>
      `${who} let down a basket with a stone in it, for a wager, and has pulled it up full of cod. There seems to be no end to them.`,
    odds: (v) => (!v.ashore && !v.seen.includes('cod') && onTheBanks(v) ? 7 : 0),
    answers: [
      {
        label: 'Let everyone fish',
        gist: 'Fresh food for days, and high spirits',
        does: (v) => withLog(fresh(stir(v, 7, -9), 5), 'Fished all day, and ate until nobody could move'),
      },
      {
        label: 'Ask how deep the stone went',
        gist: 'Shallow water may mean land. They will expect it within five days',
        does: (v) =>
          withLog(
            promise(fresh(stir(v, 5, -14), 2), 'land', 5),
            'Found the bottom with a line, and told them land cannot be far',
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
                touch(stir(v, -7, -14), card.who, -40, 0),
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
      const against = followers(view, view.card?.who);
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
        does: (v, roll, card) =>
          roll < 0.35 + v.money / 250
            ? withLog(
                { ...stir(v, 16, -20), money: 0, unrest: 'muttering', unrestSince: v.day },
                'Bought your own ship back',
              )
            : fight({ ...v, money: 0 }, roll, card),
      },
    ],
  },
};
export const CARD_IDS = Object.keys(CARDS) as readonly CardId[];

/** The cards about distance and birds follow from what is really happening, not from chance alone. */
const special = (v: Voyage): CardId | undefined => {
  const roll = (salt: number) => hash(v.seed, v.day, salt);
  const unseen = (ids: readonly CardId[]) => ids.filter((id) => !v.seen.includes(id));
  if (v.ashore === 'new') {
    const since = v.day - (v.found?.day ?? v.day);
    if (since < 4 && !v.seen.includes('reward') && roll(SALT.reward) < 0.5) return 'reward';
    if (since > 4 && v.truth[0] < 36 && !v.seen.includes('worms') && roll(SALT.reward) < 0.2) return 'worms';
    if (roll(SALT.card) < 0.07 && v.crew.length > 7 && !v.seen.includes('stay')) return 'stay';
    if (roll(SALT.shore) > 0.4 || seenAshore(v).quiet) return undefined;
    const meetings = unseen(v.wronged ? ['captives'] : ['village', 'trade', 'captives', 'surf', 'bargain']);
    return meetings[Math.floor(roll(SALT.shoreKind) * meetings.length)];
  }
  if (!v.found && v.sight?.shore === 'new' && !v.seen.includes('aground') && roll(SALT.dark) < 0.4)
    return 'aground';
  if (
    v.found &&
    v.truth[0] < 32 &&
    v.sight?.shore === 'new' &&
    !v.seen.includes('mermaids') &&
    roll(SALT.dark) < 0.5
  )
    return 'mermaids';
  if (v.found && v.log.some((e) => e.day === v.day - 1 && e.text === 'A storm')) {
    const light = roomLeft(v) > SHIPS[v.ship].hold * 0.28;
    const troubles = unseen(light ? ['lots', 'barrel', 'split', 'ballast'] : ['lots', 'barrel', 'split']);
    if (roll(SALT.tempest) < 0.6 && troubles.length > 0)
      return troubles[Math.floor(roll(SALT.shoreKind) * troubles.length)];
  }
  const gap = (v.logged - v.told) / Math.max(1, v.logged);
  const sharp = v.crew.some((s) => s.skill === 'pilot' || s.skill === 'lookout');
  if (outbound(v) && v.logged > 500 && gap > 0.05 && roll(SALT.other) < gap ** 2 * (sharp ? 0.24 : 0.04))
    return 'count';
  if (v.unrest === 'muttering' && goBetween(v) && !v.seen.includes('peacemaker') && roll(SALT.pair) < 0.4)
    return 'peacemaker';
  const near = outbound(v) && landAhead(v.truth) !== undefined;
  if (near && !v.seen.includes('stick') && roll(SALT.stick) < 0.2) return 'stick';
  return near &&
    roll(SALT.birds) < (hasSkill(v, 'lookout') ? 0.45 : 0.25) &&
    !v.seen.slice(-3).includes('birds')
    ? 'birds'
    : undefined;
};

/** Portuguese islands do not always welcome a Spanish ship back from the west. */
export const greet = (v: Voyage): Voyage =>
  v.found &&
  portOf(v) === 'palos' &&
  (v.ashore === 'azores' || v.ashore === 'madeira') &&
  !v.seen.includes('arrest') &&
  v.crew.length > 3 &&
  hash(v.seed, v.day, SALT.arrest) < 0.5
    ? { ...v, card: { id: 'arrest' }, lastCard: v.day, seen: [...v.seen, 'arrest'] }
    : v;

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
  const pair = CARDS[id].about?.(v, roll(SALT.pair));
  const who = pair?.[0] ?? pick(best.length > 0 ? best : v.crew, roll(SALT.who)).id;
  const other = pair?.[1] ?? pick(v.crew.filter(but(who)), roll(SALT.who, 1)).id;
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
