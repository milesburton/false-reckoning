import { PLACES, type Place, TOWN_IDS } from '../content/places.ts';
import { PORTS, type PortId, portOf } from '../content/ports.ts';
import { SHIP_IDS, SHIPS } from '../content/ships.ts';
import { type Charts, NO_CHARTS } from './atlas.ts';
import { nextOrder } from './captain.ts';
import { deal } from './cards.ts';
import { attempt } from './commands.ts';
import { companyOf } from './company.ts';
import { type Conditions, coldAt, hasSkill, liveADay, RATIONS } from './crew.ts';
import { type Known, known } from './known.ts';
import { isHome, isLand, isNew, landAround, landNear, onChart } from './land.ts';
import { withLog } from './log.ts';
import { feel, stir, TALES } from './mood.ts';
import { isFog, milesSeen } from './murk.ts';
import { brew } from './mutiny.ts';
import { hash } from './random.ts';
import { certain, clearNight, doubt, reckon, takeSight } from './reckoning.ts';
import { SALT } from './salts.ts';
import { milesFor, roomLeft, wear } from './ship.ts';
import { along, milesBetween, offset, shift } from './sphere.ts';
import { addStores, goodUntil, isFood, isWater, isWine, serve, spoil } from './stores.ts';
import { friendsOf, mingle, oldTies } from './ties.ts';
import type { Cause, Command, Sailor, Sight, Voyage } from './types.ts';
import { weatherAt, yearFor } from './weather.ts';
import { currentAt, monthOf, type Wind, windAt } from './winds.ts';

export const createVoyage = (
  seed: number,
  auto = false,
  charts: Charts = NO_CHARTS,
  port: PortId = 'palos',
): Voyage => {
  const { at, name } = PLACES[port];
  const [earliest, latest] = PORTS[port].season;
  const ship = SHIP_IDS[Math.floor(hash(seed, SALT.ship) * SHIP_IDS.length)] ?? 'plain';
  return {
    seed,
    ...(port === 'palos' ? {} : { port }),
    year: yearFor(seed),
    day: 0,
    leaves: earliest + Math.floor(hash(seed, SALT.season) * (latest - earliest + 1)),
    ship,
    charts,
    auto,
    truth: at,
    trueTrack: [at],
    reckoning: certain(at),
    track: [at],
    ashore: port,
    course: port === 'palos' ? 225 : 270,
    barred: false,
    coast: [],
    surveyed: [],
    coastDoubt: 0,
    landings: [],
    winds: [],
    money: SHIPS[ship].purse,
    hull: 100,
    sails: 100,
    stores: [],
    crew: [],
    signed: [],
    ties: oldTies(seed, port),
    logged: 0,
    told: 0,
    tale: 'true',
    unrest: 'quiet',
    unrestSince: 0,
    promises: [],
    homebound: false,
    lastCard: 0,
    seen: [],
    canvas: 'plain',
    ration: 'full',
    called: [port],
    log: [{ day: 0, text: `Fitting out at ${name} to look for land in the west` }],
    deaths: {},
  };
};

const DEATHS: Readonly<Record<Cause, string>> = {
  scurvy: 'died of scurvy',
  fever: 'died of fever',
  hunger: 'starved',
  thirst: 'died of thirst',
  overboard: 'was lost overboard',
};
const buried = (voyage: Voyage, { id, name }: Sailor, cause: Cause): Voyage => {
  const friends = friendsOf(voyage, id);
  const mourned = stir(stir(voyage, -3, 6), -10, 10, (s) => friends.some((f) => f.id === s.id));
  const text = `${name} ${DEATHS[cause]}`;
  return withLog(
    { ...mourned, deaths: { ...voyage.deaths, [cause]: (voyage.deaths[cause] ?? 0) + 1 } },
    friends.length > 0 ? `${text}. ${friends.map((f) => f.name).join(' and ')} took it hard` : text,
  );
};

const HARBOUR = 28;
const sightFrom = (at: Place, clear: number, port: PortId): Sight | undefined => {
  const town = TOWN_IDS.find((id) => milesBetween(at, PLACES[id].at) < HARBOUR);
  const bearings = landAround(at, clear);
  if (!town && bearings.length === 0) return undefined;
  const shore = isHome(at, port) ? 'home' : isNew(at) ? 'new' : 'old';
  return { shore, bearings, ...(town ? { town } : {}) };
};

const STEPS = 12;
interface Run {
  readonly at: Place;
  readonly sight: Sight | undefined;
  readonly miles: number;
  readonly state: 'sailing' | 'barred' | 'raised';
}

/** A day's sailing in short steps, stopping if land bars the way or a shore comes into sight. */
const runOf = (voyage: Voyage, wind: Wind): Run => {
  const miles = milesFor(voyage, voyage.course, wind) / STEPS;
  const [up, across] = along(voyage.course, miles);
  const [setNorth, setEast] = currentAt(voyage.truth);
  const clear = milesSeen(voyage.seed, voyage.leaves + voyage.day, voyage.truth, wind);
  const start: Run = { at: voyage.truth, sight: voyage.sight, miles: 0, state: 'sailing' };
  return Array.from({ length: STEPS }).reduce<Run>((run) => {
    if (run.state !== 'sailing') return run;
    const at = shift(run.at, up + setNorth / STEPS, across + setEast / STEPS);
    if (isLand(at) || !onChart(at)) return { ...run, state: 'barred' };
    const sight = sightFrom(at, clear, portOf(voyage));
    const fresh = sight && (!run.sight || (sight.town && sight.town !== run.sight.town));
    return { at, sight, miles: run.miles + miles, state: fresh ? 'raised' : 'sailing' };
  }, start);
};

const nameOf = (sight: Sight): string =>
  sight.town
    ? PLACES[sight.town].name
    : { home: 'the coast of home', old: 'a coast we know', new: 'land, on no chart we have' }[sight.shore];

const tenth = (n: number): number => Math.round(n * 10) / 10;
/** New coast is drawn once, where the pilot believes it is, mistakes included. */
const charted = (voyage: Voyage, squares?: number): Pick<Voyage, 'coast' | 'surveyed' | 'coastDoubt'> => {
  const [north, east] = offset(voyage.truth, voyage.reckoning.at);
  const seen = new Set(voyage.surveyed.map(String));
  const fresh = landNear(voyage.truth, squares)
    .map(([lat, lon]): Place => [hundredth(lat), hundredth(lon)])
    .filter((square) => !seen.has(String(square)));
  const drawn = fresh
    .map((square) => shift(square, north, east))
    .map(([lat, lon]): Place => [tenth(lat), tenth(lon)]);
  return {
    coast: [...voyage.coast, ...drawn],
    surveyed: [...voyage.surveyed, ...fresh],
    coastDoubt: voyage.coastDoubt || doubt(voyage.reckoning).east,
  };
};

const hundredth = (n: number): number => Math.round(n * 100) / 100;
const noteOf = ({ reckoning, leaves, day }: Voyage, { from, strength }: Wind): Voyage['winds'][number] => {
  const [north, east] = along(from + 180, strength);
  return {
    at: [tenth(reckoning.at[0]), tenth(reckoning.at[1])],
    month: Math.floor(monthOf(leaves + day)),
    east: hundredth(east),
    north: hundredth(north),
  };
};

const sailOn = (voyage: Voyage): Voyage => {
  const { seed, day, course } = voyage;
  const wind = windAt(voyage, voyage.leaves + day, voyage.truth);
  const run = runOf(voyage, wind);
  const damage = wear(voyage, wind);
  const guessed = reckon(voyage.reckoning, seed, day, course, run.miles);
  const pilot = hasSkill(voyage, 'pilot');
  const starlit = clearNight(seed, day, wind, pilot) ? takeSight(guessed, run.at, seed, day, pilot) : guessed;
  const sure = run.sight && run.sight.shore !== 'new';
  const { sight: _, ...rest } = voyage;
  const moved: Voyage = {
    ...rest,
    ...(run.sight ? { sight: run.sight } : {}),
    truth: run.at,
    reckoning: sure ? certain(run.at) : starlit,
    logged: sure ? 0 : voyage.logged + run.miles,
    told: sure ? 0 : voyage.told + run.miles * TALES[voyage.tale],
    barred: run.state === 'barred',
    hull: Math.max(0, voyage.hull - damage.hull),
    sails: Math.max(5, voyage.sails - damage.sails),
  };
  const drawn: Voyage = {
    ...moved,
    ...(run.sight?.shore === 'new' ? charted(moved) : {}),
    winds: [...voyage.winds, noteOf(moved, wind)],
    trueTrack: [...voyage.trueTrack, moved.truth],
    track: [...voyage.track, moved.reckoning.at],
  };
  const told = run.state === 'raised' && run.sight ? withLog(drawn, `Sighted ${nameOf(run.sight)}`) : drawn;
  const stopped = moved.barred && !voyage.barred ? withLog(told, 'Land bars this course') : told;
  const past = pastIce(stopped, run.at);
  return wind.kind === 'storm' ? storm(past) : past;
};

/** Ice is a danger only in the north, where there is enough of it, and most of all at speed or in fog. */
const ICY = 42;
const pastIce = (voyage: Voyage, at: Place): Voyage => {
  const { seed, day, leaves } = voyage;
  if (at[0] < ICY || !companyOf(voyage).some((seen) => seen.kind === 'ice')) return voyage;
  const date = leaves + day;
  const blind = isFog(milesSeen(seed, date, at, windAt(voyage, date, at))) ? 2 : 1;
  const risk = { easy: 0.03, plain: 0.12, press: 0.25 }[voyage.canvas] * blind;
  if (hash(seed, day, SALT.ice) >= risk) return voyage;
  const harm = 14 + 24 * hash(seed, day, SALT.ice, 1);
  return withLog({ ...stir(voyage, -3, 10), hull: Math.max(0, voyage.hull - harm) }, 'Struck ice');
};

const storm = (voyage: Voyage): Voyage => {
  const roll = (n: number) => hash(voyage.seed, voyage.day, n, SALT.overboard);
  const yesterday = voyage.log.some((e) => e.day === voyage.day - 1 && /^(A|The) storm/.test(e.text));
  const told = withLog(stir(voyage, 0, 5), yesterday ? 'The storm goes on' : 'A storm');
  const risk = { easy: 0.05, plain: 0.14, press: 0.28 }[voyage.canvas];
  const victim = roll(1) < risk ? voyage.crew[Math.floor(roll(2) * voyage.crew.length)] : undefined;
  return victim
    ? buried({ ...told, crew: voyage.crew.filter((s) => s !== victim) }, victim, 'overboard')
    : told;
};

const WATER_ASHORE = 4;
const FOOD_ASHORE = 2;
/** Squares of a tenth of a degree the boats can chart each way, a little further each day ashore. */
const FURTHEST = 14;
const explore = (voyage: Voyage): Voyage =>
  voyage.ashore === 'new' && voyage.found
    ? { ...voyage, ...charted(voyage, Math.min(FURTHEST, 5 + voyage.day - voyage.found.day)) }
    : voyage;

/** A day ashore on the new coast: fill what the hold will take. */
const gather = (voyage: Voyage): Voyage => {
  if (voyage.ashore !== 'new') return voyage;
  const add = (v: Voyage, good: 'water' | 'fresh-food', most: number, tonnes: number): Voyage => {
    const amount = Math.min(most, Math.floor(roomLeft(v) / tonnes));
    return amount > 0 ? { ...v, stores: addStores(v.stores, { good, amount, day: v.day }) } : v;
  };
  const watered = add(voyage, 'water', WATER_ASHORE, 0.25);
  // Nobody shows them where to look for food once they have done harm.
  return voyage.wronged ? watered : add(watered, 'fresh-food', FOOD_ASHORE, 0.06);
};

/** Millimetres in a day worth spreading a sail for. */
const DOWNPOUR = 4;
const isWet = ({ seed, year, day, leaves, truth }: Voyage): boolean =>
  year === undefined
    ? hash(seed, day, SALT.rain) < 0.1
    : weatherAt(year, leaves + day, truth).rain >= DOWNPOUR;
const rain = (voyage: Voyage): Voyage =>
  !voyage.ashore && isWet(voyage) && roomLeft(voyage) > 0.5
    ? withLog(
        { ...voyage, stores: addStores(voyage.stores, { good: 'water', amount: 2, day: voyage.day }) },
        'Caught rain in the sails',
      )
    : voyage;

/** Feeds everyone, then works out how they fare. */
const live = (voyage: Voyage): Voyage => {
  const { crew, day, seed } = voyage;
  const ashore = voyage.ashore !== undefined;
  const ration = RATIONS[voyage.ration];
  // Ashore everyone eats what the town or the shore provides.
  const food = ashore ? undefined : serve(voyage.stores, isFood, crew.length * ration);
  const water = food && serve(food.stores, isWater, crew.length * Math.max(0.75, ration));
  const wine = water && serve(water.stores, isWine, crew.length);
  const now: Conditions = {
    seed,
    day,
    fed: food ? food.share * ration : 1,
    watered: (water?.share ?? 1) * (ashore ? 1 : Math.max(0.75, ration)),
    fresh: food?.eaten.some((b) => b.good === 'fresh-food') ?? true,
    foulWater: water?.eaten.some((b) => day > goodUntil(b)) ?? false,
    ashore,
    surgeon: hasSkill(voyage, 'surgeon'),
    cold: ashore ? 0 : coldAt(voyage.truth),
  };
  const fates = crew.map((s) => liveADay(s, now));
  const lived: Voyage = {
    ...voyage,
    stores: spoil(wine?.stores ?? voyage.stores, day).stores,
    money: ashore && voyage.ashore !== 'new' ? Math.max(0, voyage.money - 1) : voyage.money,
    crew: fates.filter((f) => !f.died).map((f) => f.sailor),
  };
  return fates.reduce((v, fate) => (fate.died ? buried(v, fate.sailor, fate.died) : v), lived);
};

const over = (voyage: Voyage): Voyage => {
  const end = (how: 'sunk' | 'lost', text: string) => withLog({ ...voyage, ended: { how, text } }, text);
  if (voyage.hull <= 0) return end('sunk', 'Her hull gave way and she sank');
  return voyage.crew.length === 0 && (!voyage.ashore || voyage.ashore === 'new')
    ? end('lost', 'Nobody was left to sail her')
    : voyage;
};

/** One day, at sea or ashore. */
export const advanceDay = (voyage: Voyage): Voyage => {
  // The day waits while the crew wait for an answer.
  if (voyage.ended || voyage.card) return voyage;
  const dusk = over(live(voyage.ashore ? gather(explore(voyage)) : rain(sailOn(voyage))));
  const next = { ...dusk, day: voyage.day + 1 };
  return next.ended ? next : deal(brew(feel(mingle(next))));
};

const MOST_ORDERS = 200;
export type Captain = (view: Known) => Command | undefined;

/** The automatic captain gives the day's orders through the same door as a player, knowing no more than a player. */
export const commandShip = (voyage: Voyage, captain: Captain = nextOrder): Voyage => {
  let now = voyage;
  for (let i = 0; i < MOST_ORDERS; i++) {
    const command = now.ended ? undefined : captain(known(now));
    if (!command) return now;
    const outcome = attempt(now, command);
    if ('problem' in outcome) throw new Error(`Captain's ${command.type} was refused: ${outcome.problem}`);
    now = outcome.voyage;
  }
  throw new Error('The captain could not make up their mind');
};

export const playDay = (voyage: Voyage): Voyage => advanceDay(voyage.auto ? commandShip(voyage) : voyage);
