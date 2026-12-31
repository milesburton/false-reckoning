import './style.css';
import { APP_NAME } from './config.ts';
import { PLACES, type Place } from './content/places.ts';
import { type Atlas, chartsFrom, EMPTY, remember } from './sim/atlas.ts';
import { nextOrder } from './sim/captain.ts';
import { attempt } from './sim/commands.ts';
import { known, revealed } from './sim/known.ts';
import { courseTo, milesBetween, shift, turn } from './sim/sphere.ts';
import type { Command, Voyage } from './sim/types.ts';
import { advanceDay, createVoyage, playDay } from './sim/voyage.ts';
import { createSaves } from './storage.ts';
import { type Ask, show } from './ui/html.ts';
import { bar, cardText, ending, logList, panel, resultText, welcome } from './ui/panels.ts';
import { drawChart } from './view/chart.ts';
import { type Frame, frameFor, placeAt } from './view/projection.ts';

const find = <T extends Element>(selector: string): T => {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`The page has no ${selector}`);
  return element;
};
const [canvas, barBox, panelBox, logBox, card] = [
  find<HTMLCanvasElement>('#chart'),
  find<HTMLElement>('#bar'),
  find<HTMLElement>('#panel'),
  find<HTMLElement>('#log'),
  find<HTMLElement>('#card'),
];
const pen = canvas.getContext('2d') as CanvasRenderingContext2D;
document.title = APP_NAME;
find('#build').textContent = `${__BUILD_DATE__.slice(0, 10)} · ${__BUILD_COMMIT__}`;

const query = new URLSearchParams(location.search);
const asked = Number(query.get('seed'));
/** Seconds for a day at normal speed. */
const DAY = 3 / Math.max(1, Number(query.get('pace')) || 1);
const REST = 12;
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
  dirty: true,
};

const keep = (atlas: Atlas): void => {
  page.atlas = atlas;
  if (!asked) saves.saveAtlas(atlas);
};
const change = (voyage: Voyage): void => {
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
canvas.addEventListener('pointermove', (event) => {
  page.aim = event.pointerType === 'mouse' ? pointed(event) : undefined;
  page.dirty = true;
});
canvas.addEventListener('pointerleave', () => {
  page.aim = undefined;
  page.dirty = true;
});
canvas.addEventListener('click', (event) => {
  const place = pointed(event as PointerEvent);
  if (!place) return;
  const course = courseTo(page.voyage.reckoning.at, place);
  const leaving = page.voyage.ashore !== undefined;
  order({ type: leaving ? 'setSail' : 'steer', course });
  if (leaving && !page.problem) page.running = true;
});
document.addEventListener('keydown', (event) => {
  if (!steerable() || page.voyage.ashore) return;
  const by = { ArrowLeft: -11.25, ArrowRight: 11.25 }[event.key];
  if (by === undefined) return;
  event.preventDefault();
  order({ type: 'steer', course: turn(page.voyage.course + by) });
});
addEventListener('resize', () => {
  page.dirty = true;
});

const draw = (): void => {
  const { voyage, started, asking, running, speed } = page;
  const view = known(voyage);
  const truth = revealed(voyage);
  const can = (command: Command) => 'voyage' in attempt(voyage, command);
  const [width, height] = [innerWidth, innerHeight];
  const ratio = Math.min(2, devicePixelRatio || 1);
  if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
  }
  show(barBox, bar(view, APP_NAME, { speed, running, asking }));
  show(
    panelBox,
    `${page.problem ? `<p class="warn" role="status">${page.problem}.</p>` : ''}${panel(view, started && !voyage.auto ? can : () => false)}`,
  );
  show(logBox, logList(view));
  const worst = truth?.reduce(
    (most, place, i) => Math.max(most, milesBetween(place, voyage.track[i] ?? place)),
    0,
  );
  const says = !started
    ? welcome(voyage.charts)
    : voyage.ended
      ? ending(view, worst)
      : page.news && !voyage.auto
        ? resultText(page.news)
        : cardText(view);
  card.hidden = says === '';
  if (says) show(card, says);
  const small = width < 760;
  const top = barBox.getBoundingClientRect().height;
  page.frame = frameFor(
    {
      width,
      height,
      top,
      left: small ? 0 : panelBox.getBoundingClientRect().width,
      bottom: small ? panelBox.getBoundingClientRect().height : 0,
    },
    [
      ...voyage.track,
      ...voyage.coast,
      ...voyage.charts.land,
      ...(truth ?? []),
      PLACES.gomera.at,
      shift(view.reckoning.at, 0, -2 * view.doubt.east),
    ],
  );
  pen.setTransform(ratio, 0, 0, ratio, 0, 0);
  drawChart(pen, page.frame, { view, truth, aim: page.aim });
  Object.assign(document.body.dataset, {
    ready: 'yes',
    day: String(voyage.day),
    ended: voyage.ended?.how ?? '',
    card: voyage.card?.id ?? '',
    found: voyage.found ? 'yes' : '',
    voyages: String(page.atlas.voyages),
  });
};

let last = performance.now();
const tick = (now: number): void => {
  const seconds = Math.min(0.25, (now - last) / 1000);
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
    draw();
  }
  requestAnimationFrame(tick);
};
requestAnimationFrame(tick);
