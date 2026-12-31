import { PLACES, type Place, TOWN_IDS } from '../content/places.ts';
import { windsNear } from '../sim/atlas.ts';
import type { Known } from '../sim/known.ts';
import { LAND } from '../sim/land.ts';
import { along, shift } from '../sim/sphere.ts';
import { monthOf } from '../sim/winds.ts';
import { type Frame, project } from './projection.ts';

const INK = '#4b3222';
const isUnknown = (ring: readonly number[]): boolean => ring.some((x, i) => i % 2 === 0 && x < -3400);
const OLD_WORLD = LAND.filter((ring) => !isUnknown(ring));

export interface Picture {
  readonly view: Known;
  /** Only given once the voyage is over. */
  readonly truth: readonly Place[] | undefined;
  /** Where the pointer is, when it can set a course. */
  readonly aim: Place | undefined;
}

const outline = (
  pen: CanvasRenderingContext2D,
  frame: Frame,
  rings: readonly (readonly number[])[],
): void => {
  pen.beginPath();
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i += 2) {
      const [x, y] = project(frame, [(ring[i + 1] as number) / 100, (ring[i] as number) / 100]);
      if (i === 0) pen.moveTo(x, y);
      else pen.lineTo(x, y);
    }
    pen.closePath();
  }
};

const line = (pen: CanvasRenderingContext2D, frame: Frame, places: readonly Place[]): void => {
  pen.beginPath();
  places.forEach((place, i) => {
    const [x, y] = project(frame, place);
    if (i === 0) pen.moveTo(x, y);
    else pen.lineTo(x, y);
  });
  pen.stroke();
};

/** Compass lines from a rose, as old sea charts had. */
const compassLines = (pen: CanvasRenderingContext2D, frame: Frame): void => {
  const [x, y] = project(frame, [30, -24]);
  const reach = frame.width + frame.height;
  pen.lineWidth = 1;
  for (let i = 0; i < 32; i++) {
    const angle = (i * Math.PI) / 16;
    pen.strokeStyle = i % 4 === 0 ? 'rgba(125,60,40,.26)' : 'rgba(75,50,34,.11)';
    pen.beginPath();
    pen.moveTo(x, y);
    pen.lineTo(x + Math.sin(angle) * reach, y - Math.cos(angle) * reach);
    pen.stroke();
  }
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

const label = (pen: CanvasRenderingContext2D, text: string, x: number, y: number): void => {
  pen.font = 'italic 14px Georgia, serif';
  pen.lineWidth = 4;
  pen.strokeStyle = '#ecdcb6';
  pen.strokeText(text, x, y);
  pen.fillStyle = INK;
  pen.fillText(text, x, y);
};

/** Arrows for the winds earlier voyages met at this time of year, pointing the way they blew. */
const drawWinds = (pen: CanvasRenderingContext2D, frame: Frame, { charts, leaves, day }: Known): void => {
  pen.strokeStyle = 'rgba(47,93,107,.62)';
  pen.lineWidth = 1.6;
  for (const { at, east, north } of windsNear(charts.winds, monthOf(leaves + day))) {
    const strength = Math.hypot(east, north);
    if (strength < 0.05) continue;
    const [x, y] = project(frame, at);
    const [ux, uy] = [east / strength, -north / strength];
    const half = (0.9 + 1.6 * Math.min(1, strength)) * frame.scale * 0.8;
    const [tx, ty] = [x + ux * half, y + uy * half];
    pen.beginPath();
    pen.moveTo(x - ux * half, y - uy * half);
    pen.lineTo(tx, ty);
    for (const side of [-1, 1]) {
      pen.moveTo(tx, ty);
      pen.lineTo(tx - ux * 6 + side * uy * 4, ty - uy * 6 - side * ux * 4);
    }
    pen.stroke();
  }
};

/** Ships that never came home: the way each was last seen going. */
const drawRumours = (pen: CanvasRenderingContext2D, frame: Frame, { charts }: Known): void => {
  pen.setLineDash([2, 7]);
  pen.lineWidth = 1.8;
  for (const { from, course } of charts.rumours) {
    const { at } = PLACES[from];
    const [north, east] = along(course, 330);
    const end = shift(at, north, east);
    pen.strokeStyle = 'rgba(140,47,34,.7)';
    line(pen, frame, [at, end]);
    const [x, y] = project(frame, end);
    label(pen, '?', x - 4, y + 5);
  }
  pen.setLineDash([]);
};

const squares = (pen: CanvasRenderingContext2D, frame: Frame, places: readonly Place[]): void => {
  const size = Math.max(2, frame.scale / 10 + 0.6);
  for (const place of places) {
    const [x, y] = project(frame, place);
    pen.fillRect(x - size / 2, y - size / 2, size, size);
  }
};

export const drawChart = (
  pen: CanvasRenderingContext2D,
  frame: Frame,
  { view, truth, aim }: Picture,
): void => {
  pen.fillStyle = '#ecdcb6';
  pen.fillRect(0, 0, frame.width, frame.height);
  compassLines(pen, frame);

  outline(pen, frame, truth ? LAND : OLD_WORLD);
  pen.fillStyle = '#d3b784';
  pen.fill();
  pen.strokeStyle = INK;
  pen.lineWidth = 1.3;
  pen.stroke();

  // Old charts are fainter than what this voyage has seen for itself.
  pen.fillStyle = truth ? 'rgba(90,90,60,.3)' : 'rgba(120,78,40,.7)';
  squares(pen, frame, view.charts.land);
  pen.fillStyle = truth ? 'rgba(150,60,40,.35)' : '#96683d';
  squares(pen, frame, view.coast);
  if (!truth && !view.ended) {
    drawWinds(pen, frame, view);
    drawRumours(pen, frame, view);
    // The nearest of the old land, since a small island is easy to miss.
    const nearest = view.charts.land.reduce<Place | undefined>(
      (a, b) => (a && a[1] > b[1] ? a : b),
      undefined,
    );
    if (nearest) {
      const [x, y] = project(frame, nearest);
      label(pen, 'Land', x - 12, y + 20);
    }
  }

  for (const id of TOWN_IDS) {
    const [x, y] = project(frame, PLACES[id].at);
    pen.fillStyle = '#8c2f22';
    pen.beginPath();
    pen.arc(x, y, 3.5, 0, 7);
    pen.fill();
    label(pen, PLACES[id].name.split(',')[0] as string, x + 7, y + 4);
  }

  pen.strokeStyle = INK;
  pen.lineWidth = 1.6;
  pen.setLineDash([3, 5]);
  line(pen, frame, view.track);
  pen.setLineDash([]);
  if (truth) {
    pen.strokeStyle = '#a5281b';
    pen.lineWidth = 2.4;
    line(pen, frame, truth);
  }

  const { at } = view.reckoning;
  const [x, y] = project(frame, at);
  if (!view.ashore || view.ashore === 'new') {
    const [ex] = project(frame, shift(at, 0, view.doubt.east * 2));
    const [, ny] = project(frame, shift(at, view.doubt.north * 2, 0));
    pen.beginPath();
    pen.ellipse(x, y, Math.max(4, ex - x), Math.max(4, y - ny), 0, 0, 7);
    pen.fillStyle = 'rgba(47,93,107,.2)';
    pen.fill();
    pen.strokeStyle = 'rgba(47,93,107,.55)';
    pen.lineWidth = 1;
    pen.stroke();
  }
  if (aim) {
    pen.strokeStyle = '#2f5d6b';
    pen.setLineDash([7, 5]);
    line(pen, frame, [at, aim]);
    pen.setLineDash([]);
  }
  boat(pen, x, y);
};
