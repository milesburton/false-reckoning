import type { Place } from '../content/places.ts';
import { isNew, LAND } from './land.ts';
import { worriesOf } from './mood.ts';
import { angleBetween, courseTo, milesBetween, offset } from './sphere.ts';
import { isFood, isWater, servings } from './stores.ts';
import type { Voyage } from './types.ts';
import { currentAt } from './winds.ts';

/** One thing that went well or badly, and why. */
export interface Remark {
  readonly tone: 'good' | 'bad';
  readonly text: string;
  readonly why?: string;
}
/** Borders of today: longitude and latitude in hundredths of a degree, by country. */
export type Countries = Readonly<Record<string, readonly number[]>>;

const COASTS: readonly Place[] = LAND.flatMap((ring) =>
  Array.from(
    { length: ring.length / 2 },
    (_, i): Place => [(ring[i * 2 + 1] as number) / 100, (ring[i * 2] as number) / 100],
  ),
).filter(isNew);

const round = (miles: number): number => Math.round(miles / 10) * 10;
const listed = (words: readonly string[]): string =>
  words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;
const count = (days: number): string => (days === 1 ? 'one of them' : `${days} of them`);

/** The step of the track on which she first came ashore, or the last step of all. */
const landfallOf = ({ found, track }: Voyage): number => {
  const step = found ? track.findIndex((at) => String(at) === String(found.at)) : -1;
  return step < 0 ? track.length - 1 : step;
};

/** Where she really came ashore, by the borders of today. */
export const cameAshoreIn = (voyage: Voyage, countries: Countries): string | undefined => {
  const at = voyage.found && voyage.trueTrack[landfallOf(voyage)];
  if (!at) return undefined;
  const nearest = Object.entries(countries).map(([name, points]) => ({
    name,
    miles: points.reduce(
      (least, lon, i) =>
        i % 2 === 0 ? Math.min(least, milesBetween(at, [(points[i + 1] as number) / 100, lon / 100])) : least,
      Number.POSITIVE_INFINITY,
    ),
  }));
  const best = nearest.sort((a, b) => a.miles - b.miles)[0];
  return best && best.miles < 60 ? best.name : undefined;
};

/** When the pilot was furthest from the truth. */
export const worstError = ({ track, trueTrack }: Voyage): { readonly step: number; readonly miles: number } =>
  trueTrack.reduce(
    (worst, at, step) => {
      const miles = milesBetween(at, track[step] ?? at);
      return miles > worst.miles ? { step, miles } : worst;
    },
    { step: 0, miles: 0 },
  );

const position = (voyage: Voyage): readonly Remark[] => {
  const { track, trueTrack } = voyage;
  const step = voyage.found ? landfallOf(voyage) : worstError(voyage).step;
  const [real, believed] = [trueTrack[step], track[step]];
  if (!real || !believed) return [];
  // How much further east she was than the pilot thought.
  const off = -offset(real, believed)[1];
  const when = voyage.found ? 'When you reached land, you' : 'At worst, you';
  if (Math.abs(off) < 60)
    return voyage.found
      ? [{ tone: 'good', text: `${when} were less than 60 miles further east or west than you thought` }]
      : [];
  // Known coasts put the pilot right, so count from the last one.
  let sure = step;
  while (sure > 0 && String(track[sure]) !== String(trueTrack[sure])) sure--;
  const carried = trueTrack.slice(sure, step).reduce((sum, at) => sum + currentAt(at)[1], 0);
  const way = (miles: number) => (miles > 0 ? 'east' : 'west');
  const alike = Math.abs(carried) >= 30 && carried > 0 === off > 0;
  return [
    {
      tone: 'bad',
      text: `${when} were ${round(Math.abs(off))} miles further ${way(off)} than you thought`,
      why: alike
        ? `A current nobody aboard could feel had carried you about ${round(Math.abs(carried))} miles ${way(carried)}`
        : 'The pilot had misjudged your speed',
    },
  ];
};

const missed = (voyage: Voyage): readonly Remark[] => {
  if (voyage.found || voyage.trueTrack.length < 2) return [];
  const nearest = voyage.trueTrack.reduce(
    (best, at) =>
      COASTS.reduce((b, coast) => {
        // A quick check first: most coast is nowhere near.
        if (Math.abs(coast[0] - at[0]) * 60 > b.miles) return b;
        const miles = milesBetween(at, coast);
        return miles < b.miles ? { miles, at, coast } : b;
      }, best),
    { miles: Number.POSITIVE_INFINITY, at: [0, 0] as Place, coast: [0, 0] as Place },
  );
  const text = `You came within ${Math.max(10, round(nearest.miles))} miles of land, and never knew it`;
  return nearest.miles < 900 ? [{ tone: 'bad', text }] : [];
};

interface Leg {
  readonly days: number;
  readonly miles: number;
  /** Days with almost no wind, or with it in her face. */
  readonly foul: number;
}
const legOf = ({ trueTrack, winds }: Voyage, from: number, to: number): Leg =>
  Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i).reduce<Leg>(
    (leg, step) => {
      const [here, there, wind] = [trueTrack[step], trueTrack[step + 1], winds[step]];
      if (!here || !there || !wind) return leg;
      const against = angleBetween(courseTo(here, there), courseTo([0, 0], [-wind.north, -wind.east])) < 60;
      const calm = Math.hypot(wind.east, wind.north) < 0.14;
      return {
        days: leg.days + 1,
        miles: leg.miles + milesBetween(here, there),
        foul: leg.foul + (against || calm ? 1 : 0),
      };
    },
    { days: 0, miles: 0, foul: 0 },
  );

const pace = ({ days, miles }: Leg): number => miles / Math.max(1, days);
const sailing = (voyage: Voyage): readonly Remark[] => {
  const turn = landfallOf(voyage);
  const [out, back] = [legOf(voyage, 0, turn), legOf(voyage, turn, voyage.trueTrack.length - 1)];
  const says = (leg: Leg, way: string): Remark[] =>
    leg.days < 5
      ? []
      : [
          {
            tone: pace(leg) >= 80 ? 'good' : 'bad',
            text: `${way} ${leg.days} days at sea, at ${Math.round(pace(leg))} miles a day`,
            why:
              leg.foul === 0
                ? 'The wind never failed you'
                : `The wind was against you, or hardly blew, on ${count(leg.foul)}`,
          },
        ];
  return voyage.found
    ? [...says(out, 'The way out took'), ...says(back, 'The way back took')]
    : says(out, 'You spent');
};

const CAUSES = {
  scurvy: 'scurvy',
  fever: 'fever',
  hunger: 'hunger',
  thirst: 'thirst',
  overboard: 'the sea',
} as const;
const WHYS: Readonly<Partial<Record<keyof typeof CAUSES, string>>> = {
  scurvy: 'Nobody had fresh food for weeks',
  hunger: 'The food ran out',
  thirst: 'The water ran out',
  overboard: 'Storms sweep people away, more so under too much sail',
};
const people = (voyage: Voyage): readonly Remark[] => {
  const { deaths, log, crew, ended } = voyage;
  const taken = (Object.keys(CAUSES) as (keyof typeof CAUSES)[]).filter((cause) => deaths[cause]);
  const worst = [...taken].sort((a, b) => (deaths[b] ?? 0) - (deaths[a] ?? 0))[0];
  const day = (words: RegExp) => log.find((entry) => words.test(entry.text))?.day;
  const lives: Remark[] =
    taken.length === 0
      ? [{ tone: 'good', text: 'Nobody died' }]
      : [
          {
            tone: 'bad',
            text: `You lost ${listed(taken.map((cause) => `${deaths[cause]} to ${CAUSES[cause]}`))}`,
            ...(worst && WHYS[worst] ? { why: WHYS[worst] } : {}),
          },
        ];
  const turned = day(/turned for home|Agreed to turn|turns for home/);
  const muttered = day(/^Muttering/);
  if (ended?.how === 'overthrown' || (turned !== undefined && !voyage.found)) {
    const weights = crew
      .flatMap((s) => worriesOf(voyage, s))
      .reduce(
        (all, w) => all.set(w.why, (all.get(w.why) ?? 0) + w.fear - w.trust),
        new Map<string, number>(),
      );
    const top = [...weights].sort((a, b) => b[1] - a[1]).slice(0, 2);
    return [
      ...lives,
      {
        tone: 'bad',
        text:
          ended?.how === 'overthrown'
            ? 'The crew took the ship from you'
            : `The crew had you turn for home on day ${turned}`,
        ...(ended?.how === 'overthrown' && top.length > 0
          ? { why: `On their minds: ${listed(top.map(([why]) => why))}` }
          : muttered !== undefined
            ? { why: `The muttering began on day ${muttered}` }
            : {}),
      },
    ];
  }
  return muttered === undefined
    ? [...lives, { tone: 'good', text: 'The crew never turned against you' }]
    : [...lives, { tone: 'good', text: `They muttered from day ${muttered}, but you kept them with you` }];
};

const larder = (voyage: Voyage): readonly Remark[] => {
  const days = Math.floor(
    Math.min(servings(voyage.stores, isFood), servings(voyage.stores, isWater)) /
      Math.max(1, voyage.crew.length),
  );
  if (voyage.ended?.how !== 'home' && voyage.ended?.how !== 'empty-handed') return [];
  return days >= 10
    ? [{ tone: 'good', text: `You came home with food and water for ${days} more days` }]
    : [{ tone: 'bad', text: `You came home with food and water for only ${days} more days` }];
};

/** What really happened. There is no account until the voyage is over, because it gives everything away. */
export const accountOf = (voyage: Voyage): readonly Remark[] | undefined =>
  voyage.ended && voyage.trueTrack.length > 1
    ? [...missed(voyage), ...position(voyage), ...sailing(voyage), ...people(voyage), ...larder(voyage)]
    : undefined;
