import { FIRST_NAMES, LAST_NAMES, type Skill, type Temper, type Want } from '../content/people.ts';
import { TOWN_IDS, type TownId } from '../content/places.ts';
import { clamp, hash, pick } from './random.ts';
import { SALT } from './salts.ts';
import type { Cause, Ration, Sailor, Voyage } from './types.ts';

export const MOST_RESERVES = 60;
export const RATIONS: Readonly<Record<Ration, number>> = { full: 1, short: 0.75, half: 0.5 };

export const recruit = (seed: number, id: number, skill: Skill): Sailor => ({
  id,
  name: `${pick(FIRST_NAMES, hash(seed, id, SALT.firstName))} ${pick(LAST_NAMES, hash(seed, id, SALT.lastName))}`,
  skill,
  temper: pick<Temper>(
    ['steady', 'steady', 'bold', 'fearful', 'fearful', 'proud'],
    hash(seed, id, SALT.temper),
  ),
  want: pick<Want>(['home', 'glory', 'money', 'food'], hash(seed, id, SALT.want)),
  trust: Math.round(50 + 22 * hash(seed, id, SALT.trust)),
  fear: 8,
  health: Math.round(78 + 22 * hash(seed, id, SALT.health)),
  reserves: Math.round(40 + 20 * hash(seed, id, SALT.reserves)),
  fever: 0,
});

/** People on the quay. Palos always has one of each trade; other harbours have a few hands and perhaps a craftsman. */
export const onTheQuay = (seed: number, town: TownId, signed: readonly number[]): readonly Sailor[] => {
  const first = TOWN_IDS.indexOf(town) * 100 + 1;
  const trades: readonly Skill[] =
    town === 'palos'
      ? [
          'pilot',
          'carpenter',
          'cook',
          'surgeon',
          'lookout',
          ...Array.from({ length: 12 }, () => 'sailor' as const),
        ]
      : [
          pick<Skill>(['pilot', 'carpenter', 'cook', 'surgeon', 'lookout'], hash(seed, first, SALT.skill)),
          'sailor',
          'sailor',
          'sailor',
        ];
  return trades.map((skill, i) => recruit(seed, first + i, skill)).filter((s) => !signed.includes(s.id));
};

export const hasSkill = ({ crew }: Pick<Voyage, 'crew'>, skill: Skill): boolean =>
  crew.some((s) => s.skill === skill && s.fever === 0);

export interface Conditions {
  readonly seed: number;
  readonly day: number;
  /** Share of a full ration eaten. */
  readonly fed: number;
  readonly watered: number;
  readonly fresh: boolean;
  readonly foulWater: boolean;
  readonly ashore: boolean;
  readonly surgeon: boolean;
}

export interface Fate {
  readonly sailor: Sailor;
  readonly died?: Cause;
}

const hungerHarm = (fed: number): number => (fed >= 0.95 ? 0 : fed >= 0.7 ? 0.25 : 0.25 + (0.7 - fed) * 7);

/** One person's day: what they ate, drank and caught, and what it did to them. */
export const liveADay = (sailor: Sailor, now: Conditions): Fate => {
  const roll = (salt: number) => hash(now.seed, now.day, sailor.id, salt);
  const reserves = clamp(sailor.reserves + (now.ashore ? 8 : now.fresh ? 5 : -1), 0, MOST_RESERVES);
  const risk = 0.0015 + (now.foulWater ? 0.012 : 0) + (sailor.health < 50 ? 0.004 : 0);
  const caught = sailor.fever === 0 && roll(SALT.fever) < risk;
  const fever = caught ? 6 + Math.floor(roll(SALT.feverLength) * 8) : Math.max(0, sailor.fever - 1);
  const harm = {
    thirst: Math.max(0, 0.75 - now.watered) * 32,
    hunger: hungerHarm(now.fed),
    fever: fever > 0 ? (now.surgeon ? 2.6 : 4.5) : 0,
    scurvy: reserves === 0 ? 1.6 : 0,
  };
  const total = harm.thirst + harm.hunger + harm.fever + harm.scurvy;
  const health = clamp(sailor.health - total + (total > 0 ? 0 : now.ashore ? 5 : 1.2), 0, 100);
  const worst = (Object.keys(harm) as readonly (keyof typeof harm)[]).reduce((a, b) =>
    harm[b] > harm[a] ? b : a,
  );
  const after = { ...sailor, reserves, fever, health };
  return health > 0 ? { sailor: after } : { sailor: after, died: worst };
};
