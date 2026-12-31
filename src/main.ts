import './style.css';
import coast from './assets/coast.webp';
import picture from './assets/earth.webp';
import sharpPicture from './assets/earth-sharp.webp';
import heights from './assets/heights.bin?url';
import { APP_NAME } from './config.ts';
import type { Place } from './content/places.ts';
import { accountOf, type Countries, cameAshoreIn, worstError } from './sim/account.ts';
import { type Atlas, chartsFrom, EMPTY, remember } from './sim/atlas.ts';
import { nextOrder } from './sim/captain.ts';
import { attempt } from './sim/commands.ts';
import { known, revealed } from './sim/known.ts';
import { landedOn } from './sim/shores.ts';
import { courseTo, shift, turn } from './sim/sphere.ts';
import type { Command, Voyage } from './sim/types.ts';
import { advanceDay, createVoyage, playDay } from './sim/voyage.ts';
import { createSaves } from './storage.ts';
import { type Ask, show } from './ui/html.ts';
import { bar, cardText, ending, logList, lookButtons, panel, resultText, welcome } from './ui/panels.ts';
import { drawChart, type Reveal } from './view/chart.ts';
import { type Earth, loadEarth } from './view/earth.ts';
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
document.title = APP_NAME;
const credit = find<HTMLElement>('#credit');
find('#build').textContent = `${__BUILD_DATE__.slice(0, 10)} · ${__BUILD_COMMIT__}`;

const query = new URLSearchParams(location.search);
const asked = Number(query.get('seed'));
/** Seconds for a day at normal speed. */
const DAY = 3 / Math.max(1, Number(query.get('pace')) || 1);
const REST = 25;
/** Seconds for the satellite picture to appear, and then for the real track to be drawn. */
const FADE = 2.5;
const TELL = 7;
/** Seconds to wait for the picture before going on without it. */
const PATIENCE = 5;
const freshSeed = () => asked || Math.floor(Math.random() * 1e9);
const saves = createSaves(() => localStorage);
const saved = asked ? undefined : saves.load();

const kept = (asked ? undefined : saves.loadAtlas()) ?? EMPTY;

const page = {
  atlas: kept as Atlas,
  voyage: saved ?? createVoyage(freshSeed(), false, chartsFrom(kept)),
  started: saved !== undefined,
  running: false,
  asking: false,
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
const begin = (auto: boolean): void => {
  change(createVoyage(freshSeed(), auto, chartsFrom(page.atlas)));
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
  });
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
    [44, -4],
    [13, -50],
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
    case 'closer':
    case 'further':
      look(zoomed(view(), request.ask === 'closer' ? 1.4 : 1 / 1.4));
      return;
    case 'find-ship':
      page.chosen = undefined;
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
  page.frame && steerable() ? placeAt(page.frame, event.clientX, event.clientY) : undefined;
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
  if (!before || !page.frame) {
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
    look(zoomed(view(), Math.exp(-Math.max(-120, Math.min(120, event.deltaY)) / 500)));
  },
  { passive: false },
);
canvas.addEventListener('click', (event) => {
  if (travelled >= STILL) return;
  const place = pointed(event as PointerEvent);
  if (!place) return;
  const course = courseTo(page.voyage.reckoning.at, place);
  const leaving = page.voyage.ashore !== undefined;
  order({ type: leaving ? 'setSail' : 'steer', course });
  if (leaving && !page.problem) page.running = true;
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
    lookButtons(page.chosen !== undefined, voyage.ended && extras.earth ? page.satellite : undefined),
  );
  const says = !started
    ? welcome(voyage.charts)
    : voyage.ended
      ? ''
      : page.news && !voyage.auto
        ? resultText(page.news)
        : cardText(view);
  card.hidden = says === '';
  if (says) show(card, says);
  const small = width < 760;
  const top = barBox.getBoundingClientRect().height;
  page.room = {
    width,
    height,
    top,
    left: small ? 0 : panelBox.getBoundingClientRect().width,
    bottom: small ? panelBox.getBoundingClientRect().height : 0,
  };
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

const calm = matchMedia('(prefers-reduced-motion: reduce)');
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
  document.body.dataset.ease = String(page.pace.ease);
  document.body.dataset.triangles = String(page.share > 0 ? (extras.earth?.triangles() ?? 0) : 0);
  credit.hidden = page.share === 0;
  document.body.dataset.looking = page.camera.at.map((n) => n.toFixed(1)).join(' ');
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
    for (let i = 0; i < 20 && page.clock >= DAY && page.running; i++) {
      page.clock -= DAY;
      nextDay();
    }
  }
  if (page.dirty) {
    page.dirty = false;
    page.moved = true;
    draw();
  }
  if (page.share > 0 && page.drawn) page.pace = paced(page.pace, passed);
  page.drawn = false;
  page.idle += seconds;
  if (page.share > 0 && page.pace.ease < EASIEST && !calm.matches && page.idle >= DRIFT) page.moved = true;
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
});
requestAnimationFrame(tick);
