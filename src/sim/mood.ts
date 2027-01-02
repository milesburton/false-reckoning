import { TEMPERS } from '../content/people.ts';
import { coldAt, hasSkill, RATIONS } from './crew.ts';
import { clamp } from './random.ts';
import { isFood, isWater, isWine, servings } from './stores.ts';
import { foesOf, friendsOf } from './ties.ts';
import type { Sailor, Tale, Voyage } from './types.ts';

/** The share of each day's real distance the crew are told. */
export const TALES: Readonly<Record<Tale, number>> = { true: 1, short: 0.75, half: 0.5 };

/** Moves everyone's trust and fear, or one person's. Temper decides how hard it lands. */
export const stir = (voyage: Voyage, trust: number, fear: number, only?: (s: Sailor) => boolean): Voyage => ({
  ...voyage,
  crew: voyage.crew.map((s) =>
    only && !only(s)
      ? s
      : {
          ...s,
          trust: clamp(s.trust + trust * (trust < 0 ? TEMPERS[s.temper].hurt : 1), 0, 100),
          fear: clamp(s.fear + fear * (fear > 0 ? TEMPERS[s.temper].fear : 1), 0, 100),
        },
  ),
});

/** Moves one person. Their friends feel some of it too, and their enemies a little of the opposite. */
export const touch = (voyage: Voyage, id: number | undefined, trust: number, fear: number): Voyage => {
  const [friends, foes] = [friendsOf(voyage, id), foesOf(voyage, id)];
  const moved = stir(voyage, trust, fear, (s) => s.id === id);
  const shared = stir(moved, trust * 0.35, fear * 0.35, (s) => friends.some((f) => f.id === s.id));
  return stir(shared, trust * -0.2, 0, (s) => foes.some((f) => f.id === s.id));
};

type Aboard = Pick<
  Voyage,
  | 'crew'
  | 'ties'
  | 'stores'
  | 'ration'
  | 'told'
  | 'reckoning'
  | 'found'
  | 'homebound'
  | 'deaths'
  | 'ashore'
  | 'day'
>;
interface Worry {
  readonly why: string;
  readonly fear: number;
  readonly trust: number;
}

const daysOf = (voyage: Aboard, wanted: typeof isFood): number =>
  servings(voyage.stores, wanted) / Math.max(1, voyage.crew.length);

/** What is on one person's mind, and how heavily. The same list moves their mood and is shown to the player. */
export const worriesOf = (voyage: Aboard, sailor: Sailor): readonly Worry[] => {
  const homeward = voyage.found !== undefined || voyage.homebound;
  const ease = homeward ? 0.3 : 1;
  const days = voyage.reckoning.east.days;
  const dead = Object.values(voyage.deaths).reduce((sum, n) => sum + n, 0);
  const left = Math.min(daysOf(voyage, isFood), daysOf(voyage, isWater));
  const hungry = 1 - RATIONS[voyage.ration];
  const cold = coldAt(voyage.reckoning.at);
  const long = sailor.want === 'home' ? 1.25 : 1;
  const all: readonly Worry[] = [
    { why: 'how far we have come', fear: (voyage.told / 21.5) * ease, trust: 0 },
    {
      why: 'so long without land',
      fear: days * 0.4 * ease * long,
      trust: homeward ? 0 : -days * 0.25 * long,
    },
    { why: 'stores running low', fear: Math.max(0, 40 - left) * 0.9, trust: -Math.max(0, 25 - left) * 0.8 },
    { why: 'short rations', fear: hungry * 20, trust: -hungry * (sailor.want === 'food' ? 70 : 40) },
    { why: 'the dead', fear: Math.min(24, dead * 5), trust: -Math.min(16, dead * 3) },
    { why: 'bad blood aboard', fear: 0, trust: foesOf(voyage, sailor.id).length > 0 ? -5 : 0 },
    { why: 'the cold and the wet', fear: 24 * cold * ease, trust: -14 * cold },
    { why: 'being ill', fear: sailor.health < 50 || sailor.fever > 0 ? 12 : 0, trust: 0 },
  ];
  return all
    .filter((worry) => worry.fear > 3 || worry.trust < -3)
    .sort((a, b) => b.fear - b.trust - (a.fear - a.trust));
};

/** Friends come to feel alike, whichever way that goes. */
const lean = (voyage: Voyage): Voyage => ({
  ...voyage,
  crew: voyage.crew.map((s) => {
    const friends = friendsOf(voyage, s.id);
    if (friends.length === 0) return s;
    const pull = (key: 'trust' | 'fear') =>
      (friends.reduce((sum, f) => sum + f[key], 0) / friends.length - s[key]) * 0.08;
    return { ...s, trust: s.trust + pull('trust'), fear: s.fear + pull('fear') };
  }),
});

/** What a friend aboard is worth to somebody's spirits. */
const COMPANY = 5;
/** A day's drift in how everybody feels. */
export const feel = (voyage: Voyage): Voyage => {
  const comfort = (hasSkill(voyage, 'cook') ? 5 : 0) + (daysOf(voyage, isWine) >= 1 ? 5 : 0);
  const resting = voyage.ashore !== undefined;
  const crew = voyage.crew.map((s) => {
    const worries = resting ? [] : worriesOf(voyage, s);
    const company = friendsOf(voyage, s.id).length > 0 ? COMPANY : 0;
    const sum = (key: 'fear' | 'trust') => worries.reduce((total, worry) => total + worry[key], 0);
    const fear = clamp(8 - company + sum('fear') * TEMPERS[s.temper].fear, 0, 100);
    const trust = clamp(50 + comfort + company + sum('trust') * TEMPERS[s.temper].hurt, 0, 100);
    return {
      ...s,
      fear: s.fear + (fear - s.fear) * (resting ? 0.2 : 0.14),
      trust: s.trust + (trust - s.trust) * 0.03,
    };
  });
  return lean({ ...voyage, crew });
};

/** Somebody this much more trusting than afraid stays true to you over a friend. */
const LOYAL = 20;
/** More afraid than trusting: these are the people who would turn on you. */
export const isAgainst = (sailor: Pick<Sailor, 'trust' | 'fear'>): boolean => sailor.fear > sailor.trust;
export const shareAgainst = ({ crew }: Pick<Voyage, 'crew'>): number =>
  crew.filter(isAgainst).length / Math.max(1, crew.length);
/** Who would stand against you behind this leader: friends join them, and their enemies will not. */
export const followers = (voyage: Pick<Voyage, 'crew' | 'ties'>, leader: number | undefined): number => {
  const [friends, foes] = [friendsOf(voyage, leader), foesOf(voyage, leader)];
  return voyage.crew.filter(
    (s) =>
      s.id === leader ||
      (isAgainst(s) && !foes.includes(s)) ||
      (friends.includes(s) && s.trust - s.fear < LOYAL),
  ).length;
};
export const averageTrust = ({ crew }: Pick<Voyage, 'crew'>): number =>
  crew.reduce((sum, s) => sum + s.trust, 0) / Math.max(1, crew.length);
/** Whoever is angriest speaks for the rest. */
export const ringleader = ({ crew }: Pick<Voyage, 'crew'>): Sailor | undefined =>
  crew.reduce<Sailor | undefined>(
    (worst, s) => (!worst || s.fear - s.trust > worst.fear - worst.trust ? s : worst),
    undefined,
  );
