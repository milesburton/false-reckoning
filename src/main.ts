import './style.css';
import coast from './assets/coast.webp';
import picture from './assets/earth.webp';
import sharpPicture from './assets/earth-sharp.webp';
import heights from './assets/heights.bin?url';
import { APP_NAME } from './config.ts';
import type { Place } from './content/places.ts';
import { PORTS, type PortId, portOf } from './content/ports.ts';
import { SHIPS } from './content/ships.ts';
import { createRelief } from './relief.ts';
import { accountOf, type Countries, cameAshoreIn, worstError } from './sim/account.ts';
import { type Atlas, chartsFrom, EMPTY, remember } from './sim/atlas.ts';
import { nextOrder } from './sim/captain.ts';
import { attempt } from './sim/commands.ts';
import { known, revealed } from './sim/known.ts';
import { type Outlook, outlook } from './sim/outlook.ts';
import { roomLeft } from './sim/ship.ts';
import { landedOn } from './sim/shores.ts';
import { angleBetween, courseTo, shift, turn } from './sim/sphere.ts';
import type { Command, Voyage } from './sim/types.ts';
import { advanceDay, createVoyage, playDay } from './sim/voyage.ts';
import { createSaves } from './storage.ts';
import { type Ask, show } from './ui/html.ts';
import { bar, cardText, ending, logList, lookButtons, panel, resultText, welcome } from './ui/panels.ts';
import { drawChart, type Reveal } from './view/chart.ts';
import { type Earth, loadEarth } from './view/earth.ts';
import { bearingAt, type Eye, settled, sightOf } from './view/eye.ts';
import {
  between,
  type Camera,
  cameraFor,
  dragged,
  type Frame,
  frameOf,
  placeAt,
  type Room,
  zoomed,
} from './view/globe.ts';
import { EASIEST, FULL, paced } from './view/pace.ts';
import { drawRibbon } from './view/ribbon.ts';
import { createSea, type Scene, type Sea } from './view/sea.ts';
import { sunFor } from './view/skies.ts';
import { AT_HOME, chosen, visited } from './view/visit.ts';
import { fetchWeather } from './weather.ts';

const find = <T extends Element>(selector: string): T => {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`The page has no ${selector}`);
  return element;
};
const [canvas, lookBox, barBox, panelBox, logBox, card] = [
  find<HTMLCanvasElement>('#chart'),
  find<HTMLElement>('#look'),
  find<HTMLElement>('#bar'),
  find<HTMLElement>('#panel'),
  find<HTMLElement>('#log'),
  find<HTMLElement>('#card'),
];
const pen = canvas.getContext('2d') as CanvasRenderingContext2D;
const seaCanvas = find<HTMLCanvasElement>('#sea');
const ribbon = find<HTMLCanvasElement>('#ribbon');
document.title = APP_NAME;
const credit = find<HTMLElement>('#credit');
find('#build').textContent = `${__BUILD_DATE__.slice(0, 10)} · ${__BUILD_COMMIT__}`;

const query = new URLSearchParams(location.search);
const asked = Number(query.get('seed'));
/** Seconds for a day at normal speed. */
const DAY = 3 / Math.max(1, Number(query.get('pace')) || 1);
/** For taking pictures on a machine without a graphics chip: how much detail, whatever it costs. See pace.ts. */
const FIXED = Number(query.get('ease')) || undefined;
const REST = 25;
/** Seconds for the satellite picture to appear, and then for the real track to be drawn. */
const FADE = 2.5;
const TELL = 7;
/** Seconds to wait for the picture before going on without it. */
const PATIENCE = 5;
const freshSeed = () => asked || Math.floor(Math.random() * 1e9);
const saves = createSaves(() => localStorage);
const saved = asked ? undefined : saves.load();

/** Without its year, a voyage sails by monthly averages and needs nothing fetched. */
const unrecorded = ({ year: _, ...voyage }: Voyage): Voyage => voyage;
/** Chosen early, so that the weather is usually here before it is wanted. */
let nextSeed = freshSeed();

/** For links and pictures: the port to begin with. */
const FIRST: PortId = query.get('port') === 'bristol' ? 'bristol' : 'palos';
const kept = (asked ? undefined : saves.loadAtlas()) ?? EMPTY;

/** Where somebody stands to look at the ship, until they choose for themselves: behind her, to one side. */
const ASTERN: Eye = { facing: 0, down: -6, away: 42 };
const page = {
  /** Looking from the ship and not at the chart. */
  aboard: !asked && saves.aboard(),
  /** Whether the ship and the sea move, if the player has said. */
  moving: saves.moving(),
  /** The view of the ship on screen, and the one chosen by hand. */
  eye: undefined as Eye | undefined,
  eyeing: undefined as Eye | undefined,
  seaPace: FULL,
  seaDrawn: false,
  /** The first pictures are slow on any machine, so they do not count against it. */
  seaFirst: 3,
  seaIdle: 0,
  seaRoom: { left: 0, top: 0, width: 0, height: 0 },
  atlas: kept as Atlas,
  visit: AT_HOME,
  voyage: saved ?? unrecorded(createVoyage(nextSeed, false, chartsFrom(kept), FIRST)),
  started: saved !== undefined,
  running: false,
  asking: false,
  /** A new voyage is waiting for its weather. */
  fetching: false,
  speed: 1,
  clock: 0,
  over: 0,
  /** What came of the last answer, and why the last order was refused. */
  news: '',
  problem: '',
  aim: undefined as Place | undefined,
  frame: undefined as Frame | undefined,
  /** The view on screen, and the one chosen by hand if there is one. */
  camera: undefined as Camera | undefined,
  chosen: undefined as Camera | undefined,
  room: { width: 0, height: 0, left: 0, top: 0, bottom: 0 } as Room,
  /** Seconds spent waiting for the picture. */
  waited: 0,
  /** Seconds since the end of the voyage was first shown. */
  told: saved?.ended ? FADE + TELL : 0,
  /** Seconds since the globe was last drawn. */
  idle: 0,
  drawn: false,
  /** How much detail this machine can keep up with. */
  pace: FULL,
  satellite: true,
  share: saved?.ended ? 1 : 0,
  /** The panels need writing again, or only the globe. */
  dirty: true,
  moved: true,
};

const keep = (atlas: Atlas): void => {
  page.atlas = atlas;
  if (!asked) saves.saveAtlas(atlas);
};
/** The satellite picture and the borders of today, fetched only when land is found or the voyage ends. */
const extras = {
  asked: false,
  earth: undefined as Earth | undefined,
  failed: false,
  countries: undefined as Countries | undefined,
};
const fetchExtras = (): void => {
  if (extras.asked) return;
  extras.asked = true;
  const refresh = () => {
    page.dirty = true;
  };
  loadEarth({ picture, sharpPicture, heights, coast })
    .then((earth) => {
      extras.earth = earth;
    })
    .catch(() => {
      extras.failed = true;
    })
    .finally(refresh);
  import('./content/countries.json')
    .then((file) => {
      extras.countries = file.default;
    })
    .catch(() => {})
    .finally(refresh);
};
const change = (voyage: Voyage): void => {
  if (voyage.found || voyage.ended) fetchExtras();
  if (voyage.ended && !page.voyage.ended) keep(remember(page.atlas, voyage));
  page.voyage = voyage;
  page.dirty = true;
  if (!asked) saves.save(voyage);
};
const order = (command: Command): void => {
  const outcome = attempt(page.voyage, command);
  page.dirty = true;
  page.problem = 'problem' in outcome ? outcome.problem : '';
  if ('problem' in outcome) return;
  if (command.type === 'choose' && !outcome.voyage.ended) page.news = outcome.voyage.log.at(-1)?.text ?? '';
  change(outcome.voyage);
};
const begin = async (auto: boolean, port = portOf(page.voyage)): Promise<void> => {
  if (page.fetching) return;
  page.fetching = true;
  page.dirty = true;
  const voyage = createVoyage(nextSeed, auto, chartsFrom(page.atlas), port);
  const ready = await fetchWeather(voyage.year).then(
    () => voyage,
    () => unrecorded(voyage),
  );
  nextSeed = freshSeed();
  page.fetching = false;
  if (page.visit.why) page.aboard = false;
  change(ready);
  Object.assign(page, {
    started: true,
    asking: false,
    running: auto,
    clock: 0,
    over: 0,
    news: '',
    problem: '',
    chosen: undefined,
    told: 0,
    share: 0,
    satellite: true,
    visit: AT_HOME,
  });
};
const calm = matchMedia('(prefers-reduced-motion: reduce)');
/** The ship and the sea keep still if the device asks for it, unless the player has chosen for themselves. */
const isStill = (): boolean => !(page.moving ?? !calm.matches);
/** The sea is got ready when it is first looked at. */
const water = { sea: undefined as Sea | undefined, failed: false };
const isAboard = (): boolean => page.aboard && page.started && !page.voyage.ended && !water.failed;
const showShip = (aboard: boolean): void => {
  page.aboard = aboard;
  page.dirty = true;
  page.camera = undefined;
};
const goAboard = (aboard: boolean): void => {
  if (aboard) page.visit = chosen(page.visit);
  saves.saveAboard(aboard);
  showShip(aboard);
};
/** Shows the ship for a landfall or a storm, and then the chart again. */
const visit = (seconds: number): void => {
  const { voyage, started } = page;
  if (!started || voyage.ended || water.failed) return;
  const before = page.visit;
  page.visit = visited(
    before,
    {
      land: voyage.sight !== undefined || voyage.ashore !== undefined,
      storm: known(voyage).wind.kind === 'storm',
      aboard: page.aboard,
      day: DAY / page.speed,
    },
    seconds,
  );
  if (page.visit.why && !before.why) showShip(true);
  if (before.why && !page.visit.why && page.aboard) showShip(false);
};
let pieces = 0;
const relief = createRelief(() => {
  pieces++;
  page.moved = true;
});
/** Something worth turning to look at, the rarest first. */
const striking = () =>
  (['ice', 'ship', 'whales'] as const).flatMap((kind) =>
    known(page.voyage).company.filter((seen) => seen.kind === kind),
  )[0];
/** Seconds that a day lasts. Days go by more slowly from the ship, and more slowly still when there is something to see. */
const dayLong = (): number => {
  if (!isAboard() || page.voyage.ashore) return DAY;
  return DAY * (page.voyage.sight ? 5 : striking() ? 4 : 2.5);
};
/** Slow to work out, so it is kept until the day changes or more land arrives. */
let lookout: { readonly key: string; readonly seen: Outlook | 'waiting' | undefined } = {
  key: '',
  seen: undefined,
};
const landInView = (): Outlook | 'waiting' | undefined => {
  const { voyage } = page;
  const key = [voyage.seed, voyage.day, voyage.ashore, lookout.seen === 'waiting' ? pieces : ''].join();
  if (key !== lookout.key) {
    const seen = outlook(voyage, relief);
    lookout = {
      key: [voyage.seed, voyage.day, voyage.ashore, seen === 'waiting' ? pieces : ''].join(),
      seen,
    };
  }
  return lookout.seen;
};
/** Towards the land if there is any, or else ahead past the sails. */
const watching = (): Eye => {
  const { voyage } = page;
  const land = lookout.seen;
  if (land && land !== 'waiting' && Number.isFinite(land.nearest.miles))
    return { ...ASTERN, facing: land.nearest.bearing };
  const sight = striking();
  // To one side of the ship, or she would hide it.
  if (sight) {
    const aside = turn(sight.bearing - voyage.course + 180) >= 180 ? -15 : 15;
    return { ...ASTERN, facing: turn(sight.bearing + aside) };
  }
  const low = known(voyage).wind.kind === 'storm' ? { away: 40 } : {};
  // From whichever side of the wake has the sun more behind the eye.
  const sun = sunFor(known(voyage));
  const sides = [38, -38].map((side) => turn(voyage.course + side));
  const facing = sides.reduce((a, b) => (angleBetween(b, sun) > angleBetween(a, sun) + 5 ? b : a));
  return { ...ASTERN, ...low, facing };
};
const eyeNow = (): Eye => page.eyeing ?? page.eye ?? watching();
const gaze = (eye: Eye): void => {
  if (!page.eyeing) page.dirty = true;
  page.visit = chosen(page.visit);
  page.eyeing = settled(eye);
  page.moved = true;
};

/** Things a captain would want to be woken for. */
const urgent = (before: Voyage, after: Voyage): boolean =>
  after.card !== undefined ||
  (after.unrest === 'muttering' && before.unrest === 'quiet') ||
  after.crew.length < before.crew.length ||
  (after.barred && !before.barred) ||
  after.log
    .slice(-6)
    .some((e) => e.day === before.day && /^(Sighted|A storm)/.test(e.text) && !before.log.includes(e));

const nextDay = (): void => {
  const before = page.voyage;
  const after = playDay(before);
  change(after);
  page.problem = '';
  if (after.ended || (!after.auto && urgent(before, after))) page.running = false;
};

const stock = (): void => {
  for (let i = 0; i < 40; i++) {
    const command = nextOrder(known(page.voyage));
    if (command?.type !== 'buy' && command?.type !== 'hire') return;
    order(command);
  }
};

/** Room to sail in, and everywhere she has been or been told of. */
const following = (): Camera => {
  const { voyage } = page;
  const { doubt, reckoning } = known(voyage);
  return cameraFor([
    ...PORTS[portOf(voyage)].room,
    ...voyage.track,
    ...voyage.coast,
    ...voyage.charts.land,
    ...(revealed(voyage) ?? []),
    shift(reckoning.at, 0, -2 * doubt.east),
  ]);
};
const view = (): Camera => page.chosen ?? page.camera ?? following();
const look = (camera: Camera): void => {
  if (!page.chosen) page.dirty = true;
  page.chosen = camera;
  page.moved = true;
};

const ask = (request: Ask): void => {
  page.dirty = true;
  switch (request.ask) {
    case 'port':
      if (!page.started && !page.fetching)
        page.voyage = unrecorded(createVoyage(nextSeed, false, chartsFrom(page.atlas), request.port));
      page.moved = true;
      return;
    case 'sail-from':
      begin(page.voyage.auto, request.port);
      return;
    case 'speed':
      page.speed = request.to;
      return;
    case 'go':
    case 'pause':
      page.running = request.ask === 'go';
      return;
    case 'carry-on':
      page.news = '';
      page.running = !page.voyage.ashore;
      return;
    case 'rest':
      change(advanceDay(page.voyage));
      return;
    case 'from-ship':
    case 'from-above':
      goAboard(request.ask === 'from-ship');
      return;
    case 'moving':
    case 'still':
      page.moving = request.ask === 'moving';
      saves.saveMoving(page.moving);
      return;
    case 'closer':
    case 'further':
      if (isAboard()) {
        gaze({ ...eyeNow(), away: eyeNow().away * (request.ask === 'closer' ? 1 / 1.4 : 1.4) });
        return;
      }
      look(zoomed(view(), request.ask === 'closer' ? 1.4 : 1 / 1.4));
      return;
    case 'find-ship':
      page.chosen = undefined;
      page.eyeing = undefined;
      return;
    case 'satellite':
    case 'old-chart':
      page.satellite = request.ask === 'satellite';
      return;
    case 'replay':
      Object.assign(page, { told: 0, share: 0, satellite: true, chosen: undefined });
      return;
    case 'stock':
      stock();
      return;
    case 'new':
    case 'cancel-new':
      page.asking = request.ask === 'new';
      return;
    case 'forget':
      keep(EMPTY);
      begin(page.voyage.auto);
      return;
    case 'confirm-new':
      begin(page.voyage.auto);
      return;
    case 'captain':
    case 'watch':
      begin(request.ask === 'watch');
  }
};

document.addEventListener('click', (event) => {
  const pressed = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-does]') : null;
  if (!pressed?.dataset.does) return;
  const does = JSON.parse(pressed.dataset.does) as Command | Ask;
  if ('ask' in does) ask(does);
  else {
    order(does);
    if (!page.problem && (does.type === 'setSail' || (does.type === 'setAuto' && does.on)))
      page.running = true;
  }
});

/** Pointing at the chart sets a course from where she is believed to be. */
const steerable = () =>
  page.started && !page.voyage.card && !page.news && !page.voyage.ended && !page.voyage.auto;
const pointed = (event: PointerEvent): Place | undefined =>
  page.frame && steerable() && !isAboard() ? placeAt(page.frame, event.clientX, event.clientY) : undefined;
const steerFor = (course: number): void => {
  const leaving = page.voyage.ashore !== undefined;
  order({ type: leaving ? 'setSail' : 'steer', course });
  if (leaving && !page.problem) page.running = true;
};
/** Fingers or a mouse button held down on the globe. */
const held = new Map<number, readonly [number, number]>();
let travelled = 0;
const spread = (): number => {
  const [a, b] = [...held.values()];
  return a && b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : 0;
};
canvas.addEventListener('pointerdown', (event) => {
  if (held.size === 0) travelled = 0;
  held.set(event.pointerId, [event.clientX, event.clientY]);
  canvas.setPointerCapture(event.pointerId);
});
/** A press that wanders less than this many pixels is a click. */
const STILL = 6;
canvas.addEventListener('pointermove', (event) => {
  const before = held.get(event.pointerId);
  page.moved = true;
  if (!before || !page.frame || isAboard()) {
    page.aim = event.pointerType === 'mouse' ? pointed(event) : undefined;
    return;
  }
  const [right, down] = [event.clientX - before[0], event.clientY - before[1]];
  travelled += Math.hypot(right, down);
  const apart = spread();
  held.set(event.pointerId, [event.clientX, event.clientY]);
  if (travelled < STILL) return;
  page.aim = undefined;
  const swung = dragged(view(), page.frame, right / held.size, down / held.size);
  look(apart > 0 ? zoomed(swung, spread() / apart) : swung);
  page.camera = page.chosen;
});
for (const type of ['pointerup', 'pointercancel'] as const)
  canvas.addEventListener(type, (event) => held.delete(event.pointerId));
canvas.addEventListener('pointerleave', () => {
  page.aim = undefined;
  page.moved = true;
});
canvas.addEventListener(
  'wheel',
  (event) => {
    event.preventDefault();
    if (isAboard()) return;
    look(zoomed(view(), Math.exp(-Math.max(-120, Math.min(120, event.deltaY)) / 500)));
  },
  { passive: false },
);
canvas.addEventListener('click', (event) => {
  // Beside the view from the ship, the small chart is a way back to the large one.
  if (isAboard()) {
    goAboard(false);
    return;
  }
  if (travelled >= STILL) return;
  const place = pointed(event as PointerEvent);
  if (!place) return;
  steerFor(courseTo(page.voyage.reckoning.at, place));
});

/** In the view from the ship, dragging looks about and a click steers for that part of the horizon. */
const fingers = new Map<number, readonly [number, number]>();
let wandered = 0;
const gap = (): number => {
  const [a, b] = [...fingers.values()];
  return a && b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : 0;
};
seaCanvas.addEventListener('pointerdown', (event) => {
  if (fingers.size === 0) wandered = 0;
  fingers.set(event.pointerId, [event.clientX, event.clientY]);
  seaCanvas.setPointerCapture(event.pointerId);
});
seaCanvas.addEventListener('pointermove', (event) => {
  const before = fingers.get(event.pointerId);
  if (!before) return;
  const [right, down] = [event.clientX - before[0], event.clientY - before[1]];
  wandered += Math.hypot(right, down);
  const apart = gap();
  fingers.set(event.pointerId, [event.clientX, event.clientY]);
  if (wandered < STILL) return;
  const eye = eyeNow();
  gaze({
    facing: eye.facing - (right / fingers.size) * 0.16,
    down: eye.down + (down / fingers.size) * 0.12,
    away: apart > 0 ? (eye.away * apart) / Math.max(1, gap()) : eye.away,
  });
  page.eye = page.eyeing;
});
for (const type of ['pointerup', 'pointercancel'] as const)
  seaCanvas.addEventListener(type, (event) => fingers.delete(event.pointerId));
seaCanvas.addEventListener(
  'wheel',
  (event) => {
    event.preventDefault();
    const eye = eyeNow();
    gaze({ ...eye, away: eye.away * Math.exp(Math.max(-120, Math.min(120, event.deltaY)) / 500) });
  },
  { passive: false },
);
seaCanvas.addEventListener('click', (event) => {
  if (wandered >= STILL || !steerable() || !page.eye) return;
  const { left, top, width, height } = page.seaRoom;
  const course = bearingAt(
    sightOf(page.eye, width, height),
    ((event.clientX - left) / width) * 2 - 1,
    1 - ((event.clientY - top) / height) * 2,
  );
  steerFor(course);
});
const TURNS: Readonly<Record<string, readonly [number, number]>> = {
  ArrowLeft: [60, 0],
  ArrowRight: [-60, 0],
  ArrowUp: [0, 60],
  ArrowDown: [0, -60],
};
document.addEventListener('keydown', (event) => {
  const swing = event.shiftKey ? TURNS[event.key] : undefined;
  if (swing && page.frame) {
    event.preventDefault();
    if (isAboard()) {
      const eye = eyeNow();
      gaze({ ...eye, facing: eye.facing - swing[0] * 0.16, down: eye.down + swing[1] * 0.12 });
      return;
    }
    look(dragged(view(), page.frame, ...swing));
    return;
  }
  if (!steerable() || page.voyage.ashore) return;
  const by = { ArrowLeft: -11.25, ArrowRight: 11.25 }[event.key];
  if (by === undefined) return;
  event.preventDefault();
  order({ type: 'steer', course: turn(page.voyage.course + by) });
});
addEventListener('resize', () => {
  page.dirty = true;
});

/** Slow to work out, so it is kept until the voyage or the borders change. */
let told:
  | { readonly voyage: Voyage; readonly countries: Countries | undefined; readonly html: string }
  | undefined;
const story = (): string => {
  const { voyage } = page;
  const { countries } = extras;
  if (told?.voyage !== voyage || told.countries !== countries)
    told = {
      voyage,
      countries,
      html: ending(known(voyage), {
        remarks: accountOf(voyage) ?? [],
        country: countries && cameAshoreIn(voyage, countries),
        shores: landedOn(voyage),
        ...(voyage.year === undefined ? {} : { year: voyage.year }),
      }),
    };
  return told.html;
};

const draw = (): void => {
  const { voyage, started, asking, running, speed } = page;
  const view = known(voyage);
  const can = (command: Command) => 'voyage' in attempt(voyage, command);
  const [width, height] = [innerWidth, innerHeight];
  show(barBox, bar(view, APP_NAME, { speed, running, asking }));
  show(
    panelBox,
    voyage.ended
      ? story()
      : `${page.problem ? `<p class="warn" role="status">${page.problem}.</p>` : ''}${panel(view, started && !voyage.auto ? can : () => false)}`,
  );
  show(logBox, logList(view));
  show(
    lookBox,
    lookButtons(
      (isAboard() ? page.eyeing : page.chosen) !== undefined,
      voyage.ended && extras.earth ? page.satellite : undefined,
      started && !voyage.ended && !water.failed ? isAboard() : undefined,
      isStill(),
    ),
  );
  const says = !started
    ? welcome(voyage.charts, page.fetching, portOf(voyage))
    : voyage.ended
      ? ''
      : page.news && !voyage.auto
        ? resultText(page.news)
        : cardText(view);
  card.hidden = says === '';
  if (says) show(card, says);
  const small = width < 760;
  const top = barBox.getBoundingClientRect().height;
  const left = small ? 0 : panelBox.getBoundingClientRect().width;
  const bottom = small ? panelBox.getBoundingClientRect().height : 0;
  const aboard = isAboard();
  document.body.classList.toggle('aboard', aboard);
  seaCanvas.hidden = !aboard;
  ribbon.hidden = !aboard;
  const chart = canvas.getBoundingClientRect();
  page.room = aboard
    ? { width: chart.width, height: chart.height, top: 0, left: 0, bottom: 0 }
    : { width, height, top, left, bottom };
  page.seaRoom = {
    left,
    top,
    width: Math.max(40, width - left),
    height: Math.max(40, height - top - bottom),
  };
  for (const element of [seaCanvas, ribbon])
    Object.assign(element.style, { left: `${left}px`, top: `${top}px`, width: `${page.seaRoom.width}px` });
  seaCanvas.style.height = `${page.seaRoom.height}px`;
  Object.assign(document.body.dataset, {
    ready: 'yes',
    day: String(voyage.day),
    ended: voyage.ended?.how ?? '',
    card: voyage.card?.id ?? '',
    found: voyage.found ? 'yes' : '',
    voyages: String(page.atlas.voyages),
  });
};

/** Clouds and waves move, but not so often that they wear a battery out. */
const DRIFT = 1 / 30;
/** Where the telling of the end has got to. Nothing before the voyage is over. */
const revealAt = (frame: Frame, ratio: number, seconds: number): Reveal | undefined => {
  if (!page.voyage.ended) return undefined;
  const { earth, failed } = extras;
  page.waited = earth || failed ? PATIENCE : page.waited + seconds;
  if (page.waited >= PATIENCE) page.told += seconds;
  if (calm.matches) page.told = FADE + TELL;
  const wanted = page.satellite && earth ? 1 : 0;
  const step = calm.matches ? 1 : seconds / FADE;
  page.share += Math.max(-step, Math.min(step, wanted - page.share));
  if (page.told < FADE + TELL || page.share !== wanted) page.moved = true;
  return {
    earth: page.share > 0 ? earth?.draw(frame, ratio, performance.now() / 1000, page.pace.ease) : undefined,
    share: page.share,
    told: Math.min(1, Math.max(0, (page.told - FADE) / TELL)),
    worst: worstError(page.voyage),
  };
};

const drawGlobe = (seconds: number): void => {
  const { voyage, room } = page;
  const wanted = page.chosen ?? following();
  const share = calm.matches ? 1 : 1 - Math.exp(-seconds * 5);
  page.camera = page.camera ? between(page.camera, wanted, share) : wanted;
  page.moved = page.camera !== wanted;
  page.frame = frameOf(room, page.camera);
  const ratio = Math.min(2, devicePixelRatio || 1);
  const [wide, high] = [Math.round(room.width * ratio), Math.round(room.height * ratio)];
  if (canvas.width !== wide || canvas.height !== high) Object.assign(canvas, { width: wide, height: high });
  pen.setTransform(ratio, 0, 0, ratio, 0, 0);
  const reveal = revealAt(page.frame, ratio, seconds);
  drawChart(pen, page.frame, { view: known(voyage), truth: revealed(voyage), aim: page.aim, reveal });
  document.body.dataset.shown = reveal ? `${page.share.toFixed(1)} ${reveal.told.toFixed(1)}` : '';
  if (!isAboard()) document.body.dataset.ease = String(page.pace.ease);
  if (!isAboard())
    document.body.dataset.triangles = String(page.share > 0 ? (extras.earth?.triangles() ?? 0) : 0);
  credit.hidden = page.share === 0 && !isAboard();
  document.body.dataset.looking = page.camera.at.map((n) => n.toFixed(1)).join(' ');
};

const RIBBON = 34;
const drawSea = (seconds: number): void => {
  const { voyage, seaRoom } = page;
  const fresh = !water.sea;
  try {
    water.sea ??= createSea(seaCanvas, () => {
      page.moved = true;
    });
  } catch {
    water.failed = true;
    page.dirty = true;
    return;
  }
  const view = known(voyage);
  const land = landInView();
  const wanted = page.eyeing ?? watching();
  const from = page.eye ?? wanted;
  const share = isStill() ? 1 : 1 - Math.exp(-seconds * 2.5);
  page.eye = settled({
    facing: from.facing + (turn(wanted.facing - from.facing + 180) - 180) * share,
    down: from.down + (wanted.down - from.down) * share,
    away: from.away + (wanted.away - from.away) * share,
  });
  const ratio = Math.min(2, devicePixelRatio || 1);
  const scene: Scene = {
    course: voyage.course,
    wind: view.wind,
    ...(view.swell === undefined ? {} : { swell: view.swell }),
    clear: view.clear,
    company: view.company,
    light: view.light,
    rig: {
      ship: voyage.ship,
      canvas: voyage.canvas,
      people: voyage.crew.length,
      sails: voyage.sails,
      hull: voyage.hull,
      cargo: 1 - roomLeft(voyage) / SHIPS[voyage.ship].hold,
      anchored: voyage.ashore !== undefined,
    },
    land,
    eye: page.eye,
    width: seaRoom.width,
    height: seaRoom.height,
    ratio,
    still: isStill(),
  };
  // A machine without a graphics chip would freeze on a full picture, so it starts with the lightest.
  if (FIXED) page.seaPace = { ...FULL, ease: FIXED };
  else if (fresh && water.sea.trial(scene) > 0.03) page.seaPace = { ...FULL, ease: EASIEST };
  water.sea.draw(scene, seconds, page.seaPace.ease);
  const [wide, high] = [Math.round(seaRoom.width * ratio), RIBBON * ratio];
  if (ribbon.width !== wide || ribbon.height !== high) Object.assign(ribbon, { width: wide, height: high });
  const ink = ribbon.getContext('2d') as CanvasRenderingContext2D;
  ink.setTransform(ratio, 0, 0, ratio, 0, 0);
  const { wide: reach } = sightOf(page.eye, seaRoom.width, seaRoom.height);
  drawRibbon(ink, seaRoom.width, RIBBON, {
    facing: page.eye.facing,
    reach: (Math.atan(reach) * 180) / Math.PI,
    course: voyage.course,
    wind: view.wind.from,
    lands: voyage.sight?.bearings ?? [],
  });
  Object.assign(document.body.dataset, {
    sea: land === 'waiting' ? 'waiting' : land ? 'land' : 'open',
    triangles: String(water.sea.triangles()),
    ease: String(page.seaPace.ease),
    facing: page.eye.facing.toFixed(0),
  });
};

if (page.voyage.ended) fetchExtras();
let last = performance.now();
const tick = (now: number): void => {
  const passed = (now - last) / 1000;
  const seconds = Math.min(0.25, passed);
  last = now;
  const { voyage } = page;
  if (voyage.ended && voyage.auto && page.started) {
    page.over += seconds;
    if (page.over > REST) begin(true);
  } else if (page.running && page.started && (!voyage.ashore || voyage.auto) && (!page.news || voyage.auto)) {
    page.clock += seconds * page.speed;
    for (let i = 0; i < 20 && page.clock >= dayLong() && page.running; i++) {
      page.clock -= dayLong();
      nextDay();
    }
  }
  visit(seconds);
  if (page.dirty) {
    page.dirty = false;
    page.moved = true;
    draw();
  }
  if (page.share > 0 && page.drawn) page.pace = paced(page.pace, passed);
  page.drawn = false;
  page.idle += seconds;
  if (page.share > 0 && page.pace.ease < EASIEST && !calm.matches && page.idle >= DRIFT) page.moved = true;
  if (isAboard()) {
    if (page.seaDrawn && page.seaFirst > 0) page.seaFirst--;
    else if (page.seaDrawn) page.seaPace = paced(page.seaPace, passed);
    page.seaDrawn = false;
    page.seaIdle += seconds;
    // A machine that cannot keep up even at the lowest detail gets a new picture twice a second.
    const due = page.seaPace.ease < EASIEST || page.seaIdle >= 0.5;
    if (isStill() ? page.moved : due) {
      drawSea(page.seaIdle);
      page.seaIdle = 0;
      page.seaDrawn = true;
    }
  }
  if (page.moved) {
    drawGlobe(seconds);
    page.idle = 0;
    page.drawn = true;
  }
  requestAnimationFrame(tick);
};
// A hidden page is not slow, only stopped.
document.addEventListener('visibilitychange', () => {
  last = performance.now();
  page.drawn = false;
  page.seaDrawn = false;
});
/** A saved voyage must meet the same weather as before, so it waits for it. */
const start = async (): Promise<void> => {
  panelBox.textContent = 'Fetching the weather…';
  try {
    await fetchWeather(page.voyage.year);
  } catch {
    panelBox.textContent = 'The weather for your voyage would not download. Your voyage is safe. ';
    const again = document.createElement('button');
    again.textContent = 'Try again';
    again.addEventListener('click', () => void start());
    panelBox.append(again);
    return;
  }
  last = performance.now();
  requestAnimationFrame(tick);
  if (!page.started) fetchWeather(createVoyage(nextSeed).year).catch(() => {});
};
void start();
