import { GOOD_IDS, GOODS, type GoodId } from '../content/goods.ts';
import { SKILLS } from '../content/people.ts';
import { PLACES, type Place } from '../content/places.ts';
import { PORTS, type PortId, portOf } from '../content/ports.ts';
import { SHIPS } from '../content/ships.ts';
import { CELL, windsNear } from './atlas.ts';
import { CARDS, type CardId } from './cards.ts';
import { priceIn } from './commands.ts';
import type { Known } from './known.ts';
import { isLand, isNew } from './land.ts';
import { averageTrust, shareAgainst } from './mood.ts';
import { willNotSteer } from './mutiny.ts';
import { driveIn } from './sailing.ts';
import { roomLeft } from './ship.ts';
import { along, angleBetween, courseTo, milesBetween, shift } from './sphere.ts';
import { amountOf, goodUntil, isFood, isWater, servings, wholeUnits } from './stores.ts';
import { foesOf, friendsOf } from './ties.ts';
import type { Command, Tale } from './types.ts';
import { monthOf } from './winds.ts';

/** What sort of captain this is. Tests use a careless one to check that care matters. */
export interface Habits {
  /** Days of food and water to leave with. */
  readonly days: number;
  readonly spares: number;
  /** Turns back when stores fall to this many days with nothing found. */
  readonly turnBack: number;
  /** The latitude followed west. */
  readonly west: number;
  /** The latitude followed home, or none to steer straight for it. */
  readonly home: number | undefined;
  readonly mindsWeather: boolean;
  readonly restDays: number;
  /** People to sail with, and whether to pay for trades. */
  readonly people: number;
  readonly trades: boolean;
  readonly tale: Tale;
  /** Whether to think before answering the crew. */
  readonly listens: boolean | 'by chance';
}
export const CAREFUL: Habits = {
  days: 100,
  spares: 3,
  turnBack: 48,
  west: 21,
  home: 38,
  mindsWeather: true,
  restDays: 7,
  people: 11,
  trades: true,
  tale: 'short',
  listens: true,
};
export const CARELESS: Habits = {
  days: 45,
  spares: 0,
  turnBack: 0,
  west: 21,
  home: undefined,
  mindsWeather: false,
  restDays: 1,
  people: 9,
  trades: false,
  tale: 'true',
  listens: false,
};

/** What a good captain knows of the sea beyond each port. Habits hold the latitudes for Palos. */
interface Route {
  readonly west?: number;
  readonly home?: number;
  readonly turnBack?: number;
  /** How far south and north to look on the charts for land. */
  readonly look: readonly [number, number];
}
const ROUTES: Readonly<Record<PortId, Route>> = {
  palos: { look: [8, 32] },
  bristol: { west: 51, home: 50, turnBack: 36, look: [46, 60] },
};
/** The same habits, put to use from whichever port she left. */
const suited = (k: Known, habits: Habits): Habits => {
  const { west = habits.west, home, turnBack = habits.turnBack } = ROUTES[portOf(k)];
  return {
    ...habits,
    west,
    home: habits.home === undefined ? undefined : (home ?? habits.home),
    turnBack: Math.min(habits.turnBack, turnBack),
  };
};
const lastCall = (k: Known) => PORTS[portOf(k)].lastCall;

type Order = Command | undefined;
const daysOf = (k: Known, wanted: (good: GoodId) => boolean): number =>
  servings(k.stores, wanted) / Math.max(1, k.crew.length);
export const daysLeft = (k: Known): number => Math.min(daysOf(k, isFood), daysOf(k, isWater));

const hiring = (k: Known, habits: Habits): Order => {
  const spare = habits.people - k.crew.length;
  if (spare <= 0 || k.found) return undefined;
  const has = (skill: string) => k.crew.some((s) => s.skill === skill);
  const wanted = k.quay.filter(
    (s) => SKILLS[s.skill].fee + 60 < k.money && (s.skill === 'sailor' || (habits.trades && !has(s.skill))),
  );
  // Trades first, then whoever is least easily frightened.
  const worth = (s: (typeof wanted)[number]) =>
    (s.skill === 'sailor' ? 0 : 200) +
    s.trust -
    (s.temper === 'fearful' ? 25 : s.temper === 'proud' ? 10 : 0) +
    friendsOf(k, s.id).length * 8 -
    foesOf(k, s.id).length * 25;
  const best = [...wanted].sort((a, b) => worth(b) - worth(a))[0];
  return (
    best && {
      type: 'hire',
      id: best.id,
      why: best.skill === 'sailor' ? 'A steady pair of hands' : SKILLS[best.skill].use,
    }
  );
};

/** The answer a thoughtful captain gives, by its place in the list. */
const REPLIES: Readonly<Record<CardId, (k: Known) => number>> = {
  weed: () => 1,
  birds: () => 0,
  'ice-island': () => 0,
  fogbound: () => 0,
  cod: () => 0,
  cloud: () => 1,
  theft: () => 1,
  quarrel: (k) => (averageTrust(k) > 60 ? 3 : 2),
  'bad-blood': () => 0,
  peacemaker: () => 0,
  sick: () => 0,
  swim: () => 0,
  leak: () => 0,
  weevils: (k) => (daysLeft(k) > 60 ? 0 : 1),
  count: (k) => (averageTrust(k) > 72 ? 1 : 0),
  'no-wind-home': () => 0,
  feast: () => 0,
  overboard: () => 0,
  omen: (k) => (averageTrust(k) > 60 ? 0 : 1),
  stay: () => 1,
  needle: (k) => (averageTrust(k) > 60 ? 0 : 1),
  rolling: () => 0,
  village: (k) => (k.money > 20 ? 0 : 1),
  trade: () => 0,
  captives: () => 0,
  surf: () => 0,
  aground: () => 0,
  lots: () => 0,
  barrel: (k) => (daysLeft(k) > 20 ? 0 : 1),
  ballast: () => 0,
  arrest: () => 0,
  tears: () => 1,
  rudder: () => 0,
  stick: () => 0,
  compare: (k) => (k.told > k.logged * 0.95 ? 0 : 1),
  reward: () => 0,
  bargain: () => 0,
  worms: () => 0,
  mermaids: () => 0,
  shark: () => 0,
  split: () => 0,
  demand: (k) =>
    k.money >= 5 * k.crew.length ? 2 : k.log.some((e) => e.text.startsWith('Promised to turn')) ? 1 : 0,
  deadline: () => 0,
  attempt: (k) => (shareAgainst(k) < 0.6 ? 0 : 1),
};
const reply = (k: Known, habits: Habits): Order => {
  if (!k.card) return undefined;
  const { answers } = CARDS[k.card.id];
  const open = answers.map((a, i) => ((a.can?.(k) ?? true) ? i : -1)).filter((i) => i >= 0);
  const wish =
    habits.listens === 'by chance'
      ? (k.day * 7 + k.seen.length) % answers.length
      : habits.listens
        ? REPLIES[k.card.id](k)
        : 0;
  return { type: 'choose', option: open.includes(wish) ? wish : (open.at(-1) as number) };
};

const shopping = (k: Known, habits: Habits): Order => {
  if (!k.ashore || k.ashore === 'new') return undefined;
  // A larger hold is there to be filled.
  const need = habits.days * (SHIPS[k.ship].hold / SHIPS.plain.hold) * k.crew.length;
  const wanted: Readonly<Record<GoodId, number>> = {
    water: need / GOODS.water.serves,
    biscuit: (need * 0.5) / GOODS.biscuit.serves,
    'salt-meat': (need * 0.45) / GOODS['salt-meat'].serves,
    'fresh-food': habits.spares > 0 ? 5 : 0,
    timber: habits.spares,
    canvas: habits.spares + 1,
    wine: habits.spares > 0 ? 3 : 0,
  };
  const order = [...GOOD_IDS].sort(
    (a, b) =>
      ['water', 'biscuit', 'salt-meat', 'fresh-food', 'canvas', 'timber', 'wine'].indexOf(a) -
      ['water', 'biscuit', 'salt-meat', 'fresh-food', 'canvas', 'timber', 'wine'].indexOf(b),
  );
  for (const good of order) {
    const price = priceIn(k, good) as number;
    const amount = Math.min(
      Math.ceil(wanted[good]) - wholeUnits(k.stores, good),
      Math.floor(k.money / price),
      Math.floor((roomLeft(k) + 1e-9) / GOODS[good].tonnes),
    );
    if (amount > 0) return { type: 'buy', good, amount, why: `Enough for about ${habits.days} days` };
  }
  return undefined;
};

/** Charts aboard show the old world only. */
const charted = (at: Place): boolean => isLand(at) && !isNew(at);

/** The course that makes most ground in a direction, given the wind and any land in the way. Closing means land ahead is wanted. */
export const bestCourse = (k: Known, wanted: number, closing = false): number => {
  const inSight = (course: number, apart: number) =>
    (k.sight?.bearings ?? []).some((bearing) => angleBetween(bearing, course) < apart);
  const onCharts = (course: number) =>
    !closing &&
    [15, 30, 50].some((miles) => {
      const [north, east] = along(course, miles);
      return charted(shift(k.reckoning.at, north, east));
    });
  const drive = driveIn(k.ship, k.wind);
  const gain = (course: number) =>
    Math.cos((angleBetween(course, wanted) * Math.PI) / 180) * drive(course) +
    (course === k.course ? 0.06 : 0);
  const all = [wanted, k.course, ...Array.from({ length: 16 }, (_, i) => i * 22.5)].filter(
    (course) => !willNotSteer(k, course),
  );
  // Keep well off if possible, then just off, then anywhere but the way that failed.
  const choices = [
    all.filter((course) => !inSight(course, 30) && !onCharts(course)),
    all.filter((course) => !inSight(course, 12)),
    all.filter((course) => course !== k.course),
  ].find((some) => some.length > 0) as readonly number[];
  return choices.reduce((best, course) => (gain(course) > gain(best) ? course : best));
};

/** The nearest land on charts from earlier voyages, wrongly placed or not. */
const promised = (k: Known): Place | undefined => {
  const [south, north] = ROUTES[portOf(k)].look;
  const { at } = PLACES[lastCall(k)];
  return k.charts.land
    .filter(([lat]) => lat > south && lat < north)
    .reduce<Place | undefined>(
      (best, place) => (!best || milesBetween(at, place) < milesBetween(at, best) ? place : best),
      undefined,
    );
};

const SOUTHMOST = 14;
/** The latitude where the charts show most wind to the west at this season, or a little beyond if it was the edge of what is known. */
const trades = (k: Known): number | undefined => {
  const met = windsNear(k.charts.winds, monthOf(k.leaves + k.day)).filter(
    ({ at }) => at[0] > 8 && at[0] < 30 && at[1] < -24,
  );
  const rows = Object.values(Object.groupBy(met, ({ at }) => String(at[0]))).flatMap((notes = []) => {
    const days = notes.reduce((sum, w) => sum + w.days, 0);
    const west = -notes.reduce((sum, w) => sum + w.east * w.days, 0) / days;
    return notes[0] && days >= 5 ? [{ lat: notes[0].at[0], west }] : [];
  });
  const best = [...rows].sort((a, b) => b.west - a.west)[0];
  if (!best) return undefined;
  const edge = rows.every((row) => row.lat >= best.lat);
  return Math.max(SOUTHMOST, edge ? best.lat - CELL : best.lat);
};

/** Degrees of latitude taken together when looking along a charted coast. */
const BAND = 2;
const NORTHMOST = 57;
/** The latitude at which the charted coast is the shortest sail from Ireland, or a little north if that was the edge of what is known. */
const shortest = (k: Known): number | undefined => {
  const [south, north] = ROUTES.bristol.look;
  const coast = k.charts.land.filter(([lat, lon]) => lat > south && lat < north && lon < -40);
  const rows = Object.values(Object.groupBy(coast, ([lat]) => String(Math.floor(lat / BAND)))).flatMap(
    (land = []) => {
      const east = land.map(([, lon]) => lon).sort((a, b) => b - a);
      // The nearest quarter, and not the nearest place, which is often the worst mistake on the chart.
      const lon = east[Math.floor(east.length / 4)];
      const lat = (Math.floor((land[0] as Place)[0] / BAND) + 0.5) * BAND;
      return lon === undefined || land.length < 4
        ? []
        : [{ lat, miles: milesBetween(PLACES.kinsale.at, [lat, lon]) }];
    },
  );
  const best = [...rows].sort((a, b) => a.miles - b.miles)[0];
  if (!best) return undefined;
  const edge = rows.every((row) => row.lat <= best.lat);
  return Math.min(NORTHMOST, edge ? best.lat + BAND : best.lat);
};

const headFor = (
  k: Known,
  habits: Habits,
  homeward: boolean,
): { readonly course: number; readonly why: string } => {
  const { at } = k.reckoning;
  const northern = portOf(k) === 'bristol';
  if (homeward && northern) {
    const far = at[1] < -12 && habits.home !== undefined && Math.abs(at[0] - habits.home) > 1.5;
    return far
      ? { course: at[0] > (habits.home as number) ? 110 : 70, why: 'East, and down the latitude of home' }
      : { course: courseTo(at, [50.1, -5.4]), why: 'For home' };
  }
  if (homeward) {
    const far = at[1] < -16;
    // Close in, any part of the home coast will do, so do not fight the wind for a better one.
    const landfall: Place = far ? [habits.home ?? 37, -8.6] : at[0] > 37.3 ? [at[0], -8.6] : [37, -7];
    if (far && habits.home !== undefined && at[0] < habits.home - 1.5)
      return { course: at[1] < -40 ? 20 : 35, why: 'North, to look for a wind that blows us home' };
    return { course: courseTo(at, landfall), why: 'For home' };
  }
  if (!k.called.includes(lastCall(k)))
    return {
      course: courseTo(at, PLACES[lastCall(k)].at),
      why: `To ${PORTS[portOf(k)].beyond} for water and fresh food`,
    };
  // Go by the charts where there are any: for the best wind in the south, and the shortest way in the north.
  const learnt = northern ? shortest(k) : trades(k);
  const west = learnt ?? habits.west;
  if (northern)
    return {
      course: at[0] > west + 1 ? 255 : at[0] < west - 1 ? 285 : 270,
      why: learnt ? 'West, where our charts show the shortest way' : 'West, until there is land',
    };
  return at[0] > west + 1
    ? { course: 225, why: 'South-west, to where the wind blows from behind' }
    : {
        course: at[0] < west - 2 ? 285 : 270,
        why: learnt ? 'West, where our charts show a good wind' : 'West, until there is land',
      };
};

/** Whether the chart says there is land well within reach of the stores. */
const nearly = (k: Known): boolean => {
  const land = promised(k);
  return land !== undefined && milesBetween(k.reckoning.at, land) / 80 < daysLeft(k) * 0.6;
};

const restock = (k: Known, habits: Habits): Order => {
  const foul = k.stores.find((b) => b.good === 'water' && k.day > goodUntil(b) - 45 && b.day < k.day - 8);
  if (foul)
    return {
      type: 'discard',
      good: 'water',
      amount: foul.amount,
      why: 'It will be foul before we are home. There is sweet water here',
    };
  const landed = k.log.findLast((entry) => /^Went ashore/.test(entry.text))?.day ?? k.day;
  const sick = k.crew.some((s) => s.health < 70 || s.reserves < 45);
  const thirsty = daysOf(k, isWater) < 75 && roomLeft(k) > 0.3;
  const rested = k.day - landed >= habits.restDays && (!sick || k.day - landed > 25) && !thirsty;
  if (!rested && k.day - landed < 30) return undefined;
  const { course, why } = headFor(k, habits, true);
  return { type: 'setSail', course: bestCourse(k, course), why };
};

const mend = (k: Known): Order => {
  if (k.hull < 82 && amountOf(k.stores, 'timber') >= 1)
    return { type: 'mend', part: 'hull', why: 'Before it gets worse' };
  return k.sails < 82 && amountOf(k.stores, 'canvas') >= 1
    ? { type: 'mend', part: 'sails', why: 'Torn sails lose miles' }
    : undefined;
};

export const captainWith =
  (usual: Habits) =>
  (k: Known): Order => {
    const habits = suited(k, usual);
    if (k.ended) return undefined;
    if (k.card) return reply(k, habits);
    const fix = mend(k);
    if (fix) return fix;
    const homeward =
      k.found !== undefined ||
      k.homebound ||
      (k.called.includes(lastCall(k)) && daysLeft(k) < habits.turnBack && !nearly(k) && !k.ashore);
    if (k.ashore === 'new') return restock(k, habits);
    if (k.ashore) {
      const wants = hiring(k, habits) ?? shopping(k, habits);
      if (wants) return wants;
      if (k.tale !== habits.tale)
        return { type: 'setTale', tale: habits.tale, why: 'So that nobody is frightened by how far we go' };
      const { course, why } = headFor(k, habits, homeward);
      return { type: 'setSail', course: bestCourse(k, course), why };
    }
    if (k.sight) {
      const { shore, town } = k.sight;
      if (shore === 'home' && homeward) return { type: 'land', why: 'We are home' };
      if (shore === 'new' && !k.found) return { type: 'land', why: 'Water, food and a look at the place' };
      if (town === lastCall(k) && !k.called.includes(town))
        return { type: 'land', why: 'The last harbour we know of' };
      if (
        town &&
        town !== portOf(k) &&
        homeward &&
        k.money > 5 &&
        daysLeft(k) < 20 &&
        k.called.at(-1) !== town
      )
        return { type: 'land', why: 'Stores are low' };
    }
    const icy = k.reckoning.at[0] > 42 && k.company.some(({ kind }) => kind === 'ice');
    const canvas = habits.mindsWeather && (k.wind.kind === 'storm' || icy) ? 'easy' : 'plain';
    if (canvas !== k.canvas)
      return {
        type: 'setCanvas',
        canvas,
        why:
          canvas === 'plain'
            ? 'The weather has eased'
            : icy
              ? 'Slowly, with ice about'
              : 'Too much sail in a storm breaks ships',
      };
    const homeDays = milesBetween(k.reckoning.at, PLACES[portOf(k)].at) / 75;
    const ration =
      homeward && daysLeft(k) < homeDays * 0.8
        ? 'half'
        : homeward && daysLeft(k) < homeDays
          ? 'short'
          : 'full';
    if (ration !== k.ration && !(k.ration !== 'full' && daysLeft(k) < homeDays * 1.3))
      return {
        type: 'setRation',
        ration,
        why: ration === 'full' ? 'There is enough again' : 'It has to last until home',
      };
    // With land on every side no course looks good for long, so stop changing it.
    if (k.log.filter((e) => e.day === k.day && e.text.startsWith('Steered')).length >= 3) return undefined;
    const { course, why } = headFor(k, habits, homeward);
    const best = bestCourse(k, course, homeward && k.reckoning.at[1] > -16);
    return angleBetween(best, k.course) > 6 ? { type: 'steer', course: best, why } : undefined;
  };

export const nextOrder = captainWith(CAREFUL);
