import farRings from '../content/far-land.json' with { type: 'json' };
import { PLACES, type Place, TOWN_IDS } from '../content/places.ts';
import { windsNear } from '../sim/atlas.ts';
import type { Known } from '../sim/known.ts';
import { LAND } from '../sim/land.ts';
import { along, courseTo, milesBetween, shift } from '../sim/sphere.ts';
import { monthOf } from '../sim/winds.ts';
import { type Frame, outlinesOf, project, spotFor, turned, type Vector, vectorOf } from './globe.ts';

const INK = '#4b3222';
const PAPER = '#ecdcb6';
const LETTERS = 'italic 14px Georgia, serif';
type Ring = readonly number[];
const isUnknown = (ring: Ring): boolean => ring.some((x, i) => i % 2 === 0 && x < -3400);
/** Lakes run the other way round from land. */
const isLake = (ring: Ring): boolean =>
  ring.reduce((sum, x, i) => {
    if (i % 2 === 1) return sum;
    const next = (i + 2) % ring.length;
    return sum + x * (ring[next + 1] as number) - (ring[next] as number) * (ring[i + 1] as number);
  }, 0) > 0;
const vectors = (ring: Ring): readonly Vector[] =>
  Array.from({ length: ring.length / 2 }, (_, i) =>
    vectorOf([(ring[i * 2 + 1] as number) / 100, (ring[i * 2] as number) / 100]),
  );
/** What a chart aboard shows before anyone sails west, and everything there is. */
const OLD_WORLD = [...LAND.filter((ring) => !isUnknown(ring)), ...farRings.filter(isLake)].map(vectors);
const WHOLE_WORLD = [...LAND, ...farRings].map(vectors);

export interface Reveal {
  /** The satellite picture in this view, if there is one, and how far it has faded in, from 0 to 1. */
  readonly earth: CanvasImageSource | undefined;
  readonly share: number;
  /** How much of the real track has been drawn, from 0 to 1. */
  readonly told: number;
  /** The step at which the pilot was most wrong. */
  readonly worst: { readonly step: number; readonly miles: number };
}
export interface Picture {
  readonly view: Known;
  /** Only given once the voyage is over. */
  readonly truth: readonly Place[] | undefined;
  /** The end of a voyage, or nothing before it. */
  readonly reveal?: Reveal | undefined;
  /** Where the pointer is, when it can set a course. */
  readonly aim: Place | undefined;
}

const path = (
  pen: CanvasRenderingContext2D,
  points: readonly (readonly [number, number])[],
  join = false,
): void => {
  for (const [i, [x, y]] of points.entries()) {
    if (i === 0 && !join) pen.moveTo(x, y);
    else pen.lineTo(x, y);
  }
};

const land = (pen: CanvasRenderingContext2D, frame: Frame, rings: readonly (readonly Vector[])[]): void => {
  const { coasts, shapes } = outlinesOf(frame, rings);
  pen.beginPath();
  for (const shape of shapes) {
    shape.forEach(({ line, rim }, i) => {
      path(pen, line, i > 0);
      if (rim) pen.arc(...frame.middle, frame.radius, rim[0], rim[1]);
    });
    pen.closePath();
  }
  pen.fillStyle = '#d3b784';
  pen.fill();
  pen.beginPath();
  for (const coast of coasts) path(pen, coast);
  pen.strokeStyle = INK;
  pen.lineWidth = 1.3;
  pen.stroke();
};

/** A line over the globe, lifted off the paper wherever it goes round the back. */
const trace = (pen: CanvasRenderingContext2D, frame: Frame, places: readonly Vector[]): void => {
  let drawing = false;
  for (const place of places) {
    const [right, up, near] = turned(frame, place);
    const [x, y] = [frame.middle[0] + right * frame.radius, frame.middle[1] - up * frame.radius];
    if (near <= 0) drawing = false;
    else if (drawing) pen.lineTo(x, y);
    else {
      pen.moveTo(x, y);
      drawing = true;
    }
  }
};
const line = (pen: CanvasRenderingContext2D, frame: Frame, places: readonly Place[]): void => {
  pen.beginPath();
  trace(pen, frame, places.map(vectorOf));
  pen.stroke();
};

/** The way a ship goes on one steady course. */
const steady = (from: Place, course: number, miles: number, step = 120): readonly Place[] => {
  const steps = Math.max(1, Math.ceil(miles / step));
  const [north, across] = along(course, miles / steps);
  const places: Place[] = [from];
  for (let i = 0; i < steps; i++) {
    const next = shift(places[i] as Place, north, across);
    if (Math.abs(next[0]) > 82) break;
    places.push(next);
  }
  return places;
};

/** Compass lines from a rose, as old sea charts had. On a globe, steady courses are curves. */
const ROSE = Array.from({ length: 32 }, (_, i) => steady([30, -24], i * 11.25, 5000).map(vectorOf));
/** Every fifteen degrees north and south, since that is the one thing the stars tell. */
const PARALLELS = [-60, -45, -30, -15, 0, 15, 30, 45, 60, 75].map((lat) =>
  Array.from({ length: 121 }, (_, i) => vectorOf([lat, i * 3 - 180])),
);
const compassLines = (pen: CanvasRenderingContext2D, frame: Frame): void => {
  pen.lineWidth = 1;
  pen.strokeStyle = 'rgba(75,50,34,.14)';
  pen.beginPath();
  for (const parallel of PARALLELS) trace(pen, frame, parallel);
  pen.stroke();
  ROSE.forEach((ray, i) => {
    pen.strokeStyle = i % 4 === 0 ? 'rgba(125,60,40,.26)' : 'rgba(75,50,34,.11)';
    pen.beginPath();
    trace(pen, frame, ray);
    pen.stroke();
  });
};

const boat = (pen: CanvasRenderingContext2D, x: number, y: number): void => {
  pen.fillStyle = INK;
  pen.beginPath();
  pen.moveTo(x - 11, y);
  pen.quadraticCurveTo(x, y + 13, x + 11, y);
  pen.fill();
  pen.fillStyle = '#fbf3de';
  pen.strokeStyle = INK;
  pen.lineWidth = 1.5;
  for (const [left, wide, high] of [
    [-8, 8, 12],
    [1, 7, 9],
  ] as const) {
    pen.beginPath();
    pen.rect(x + left, y - 3 - high, wide, high);
    pen.fill();
    pen.stroke();
  }
};

const label = (
  pen: CanvasRenderingContext2D,
  spot: readonly [number, number] | undefined,
  text: string,
  right: number,
  down: number,
  bright = false,
): void => {
  if (!spot) return;
  const [x, y] = [spot[0] + right, spot[1] + down];
  pen.font = LETTERS;
  pen.lineWidth = bright ? 3 : 4;
  pen.lineJoin = 'round';
  pen.strokeStyle = bright ? 'rgba(8,16,34,.8)' : PAPER;
  pen.strokeText(text, x, y);
  pen.fillStyle = bright ? '#fff6dc' : INK;
  pen.fillText(text, x, y);
};

/** Arrows for the winds earlier voyages met at this time of year, pointing the way they blew. */
const drawWinds = (pen: CanvasRenderingContext2D, frame: Frame, { charts, leaves, day }: Known): void => {
  pen.strokeStyle = 'rgba(47,93,107,.62)';
  pen.lineWidth = 1.6;
  pen.beginPath();
  for (const { at, east, north } of windsNear(charts.winds, monthOf(leaves + day))) {
    const strength = Math.hypot(east, north);
    if (strength < 0.05) continue;
    const half = (45 + 75 * Math.min(1, strength)) / strength;
    const tail = project(frame, shift(at, -north * half, -east * half));
    const tip = project(frame, shift(at, north * half, east * half));
    if (!tail || !tip) continue;
    const long = Math.hypot(tip[0] - tail[0], tip[1] - tail[1]) || 1;
    const [ux, uy] = [(tip[0] - tail[0]) / long, (tip[1] - tail[1]) / long];
    pen.moveTo(...tail);
    pen.lineTo(...tip);
    for (const side of [-1, 1]) {
      pen.moveTo(...tip);
      pen.lineTo(tip[0] - ux * 6 + side * uy * 4, tip[1] - uy * 6 - side * ux * 4);
    }
  }
  pen.stroke();
};

/** Ships that never came home: the way each was last seen going. */
const drawRumours = (pen: CanvasRenderingContext2D, frame: Frame, { charts }: Known): void => {
  for (const { from, course } of charts.rumours) {
    const way = steady(PLACES[from].at, course, 330);
    pen.strokeStyle = 'rgba(140,47,34,.7)';
    pen.lineWidth = 1.8;
    pen.setLineDash([2, 7]);
    line(pen, frame, way);
    pen.setLineDash([]);
    label(pen, project(frame, way.at(-1) as Place), '?', -4, 5);
  }
};

/** Coast as it was drawn aboard: squares of land, inked round the outside. */
const inked = (
  pen: CanvasRenderingContext2D,
  frame: Frame,
  places: readonly Place[],
  fill: string,
  edge: string,
): void => {
  const size = Math.max(2.5, (frame.radius * Math.PI) / 1800 + 0.6);
  const spots = places.map((place) => project(frame, place)).filter((spot) => spot !== undefined);
  for (const [style, wide] of [
    [edge, size + 2.4],
    [fill, size],
  ] as const) {
    pen.fillStyle = style;
    for (const [x, y] of spots) pen.fillRect(x - wide / 2, y - wide / 2, wide, wide);
  }
};

/** The smudge: she is inside it about nine times in ten. */
const smudge = (pen: CanvasRenderingContext2D, frame: Frame, { reckoning, doubt }: Known): void => {
  const smallest = (4 / frame.radius) * 3438;
  const [north, across] = [Math.max(smallest, doubt.north * 2), Math.max(smallest, doubt.east * 2)];
  const edge = Array.from({ length: 49 }, (_, i) => {
    const angle = (i * Math.PI) / 24;
    return shift(reckoning.at, Math.sin(angle) * north, Math.cos(angle) * across);
  });
  pen.fillStyle = 'rgba(47,93,107,.2)';
  pen.strokeStyle = 'rgba(47,93,107,.55)';
  pen.lineWidth = 1;
  pen.beginPath();
  trace(pen, frame, edge.map(vectorOf));
  pen.fill();
  pen.stroke();
};

/** Joins where she was to where she was thought to be, at the worst of it. Says where its label should go. */
const drawWorst = (
  pen: CanvasRenderingContext2D,
  frame: Frame,
  believed: readonly Place[],
  real: readonly Place[],
  { worst }: Reveal,
  bright: boolean,
): readonly { readonly spot: readonly [number, number]; readonly name: string }[] => {
  const [a, b] = [real[worst.step], believed[worst.step]];
  if (!a || !b || worst.miles < 60) return [];
  pen.strokeStyle = bright ? '#ffffff' : INK;
  pen.lineWidth = 1.6;
  line(pen, frame, [a, b]);
  const spot = project(frame, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
  return spot ? [{ spot, name: `${Math.round(worst.miles / 10) * 10} miles out` }] : [];
};

const disc = (pen: CanvasRenderingContext2D, { middle, radius }: Frame, more = 0): void => {
  pen.beginPath();
  pen.arc(...middle, radius + more, 0, Math.PI * 2);
};
/** Light from the upper left, darker towards the rim. */
const shade = (pen: CanvasRenderingContext2D, frame: Frame): void => {
  const { middle, radius } = frame;
  const light = pen.createRadialGradient(
    middle[0] - radius * 0.35,
    middle[1] - radius * 0.4,
    radius * 0.2,
    ...middle,
    radius,
  );
  light.addColorStop(0, 'rgba(255,248,225,.2)');
  light.addColorStop(0.55, 'rgba(120,80,40,.03)');
  light.addColorStop(0.88, 'rgba(80,48,20,.2)');
  light.addColorStop(1, 'rgba(45,25,10,.55)');
  disc(pen, frame);
  pen.fillStyle = light;
  pen.fill();
};

export const drawChart = (
  pen: CanvasRenderingContext2D,
  frame: Frame,
  { view, truth, aim, reveal }: Picture,
): void => {
  pen.fillStyle = '#33251b';
  pen.fillRect(0, 0, frame.width, frame.height);
  // The brass ring an old globe turns in.
  disc(pen, frame, 7);
  pen.strokeStyle = '#a07c3c';
  pen.lineWidth = 5;
  pen.stroke();
  disc(pen, frame);
  pen.fillStyle = PAPER;
  pen.fill();
  compassLines(pen, frame);
  land(pen, frame, truth ? WHOLE_WORLD : OLD_WORLD);

  // Old charts are fainter than what this voyage has seen for itself.
  if (truth) {
    inked(pen, frame, view.charts.land, 'rgba(90,90,60,.3)', 'transparent');
    inked(pen, frame, view.coast, 'rgba(150,60,40,.35)', 'transparent');
  } else {
    inked(pen, frame, view.charts.land, '#dcc79a', '#8b6c50');
    inked(pen, frame, view.coast, '#cfa869', INK);
  }
  shade(pen, frame);
  const lit = reveal?.earth ? reveal.share : 0;
  const bright = lit > 0.5;
  if (reveal?.earth && lit > 0) {
    pen.globalAlpha = lit;
    pen.drawImage(reveal.earth, 0, 0, frame.width, frame.height);
    pen.globalAlpha = 1;
    // The coast as it was drawn aboard, laid over the coast as it is.
    inked(pen, frame, view.coast, 'transparent', `rgba(255,214,120,${0.75 * lit})`);
  }
  if (!truth && !view.ended) {
    drawWinds(pen, frame, view);
    drawRumours(pen, frame, view);
    // The nearest of the old land, since a small island is easy to miss.
    const nearest = view.charts.land.reduce<Place | undefined>(
      (a, b) => (a && a[1] > b[1] ? a : b),
      undefined,
    );
    if (nearest) label(pen, project(frame, nearest), 'Land', -12, 20);
  }

  pen.lineWidth = bright ? 2 : 1.6;
  pen.strokeStyle = bright ? '#fff0c4' : INK;
  pen.setLineDash([3, 5]);
  line(pen, frame, view.track);
  pen.setLineDash([]);
  const so = truth?.slice(0, Math.max(1, Math.ceil(truth.length * (reveal?.told ?? 1))));
  if (so) {
    pen.lineWidth = 2.6;
    pen.strokeStyle = bright ? '#ff5a3c' : '#a5281b';
    line(pen, frame, so);
  }
  const worst = reveal && so ? drawWorst(pen, frame, view.track, so, reveal, bright) : [];
  const spots = TOWN_IDS.flatMap((id) => {
    const spot = project(frame, PLACES[id].at);
    return spot ? [{ spot, name: PLACES[id].name.split(',')[0] as string }] : [];
  });
  pen.font = LETTERS;
  const taken: Parameters<typeof spotFor>[2][number][] = spots.map(({ spot: [x, y] }) => [
    x - 4,
    y - 4,
    x + 4,
    y + 4,
  ]);
  for (const { spot, name } of [...worst, ...spots]) {
    const free = spotFor(spot, pen.measureText(name).width, taken);
    if (!free) continue;
    label(pen, free.at, name, 0, 0, bright);
    taken.push(free.box);
  }
  pen.fillStyle = bright ? '#ff9d7a' : '#8c2f22';
  for (const { spot } of spots) {
    pen.beginPath();
    pen.arc(...spot, 3.5, 0, 7);
    pen.fill();
  }

  const at = so && so.length < (truth?.length ?? 0) ? (so.at(-1) as Place) : view.reckoning.at;
  if (!truth && (!view.ashore || view.ashore === 'new')) smudge(pen, frame, view);
  if (aim) {
    pen.strokeStyle = '#2f5d6b';
    pen.lineWidth = 1.6;
    pen.setLineDash([7, 5]);
    line(pen, frame, steady(at, courseTo(at, aim), milesBetween(at, aim)));
    pen.setLineDash([]);
  }
  const ship = project(frame, at);
  if (ship) boat(pen, ...ship);
};
