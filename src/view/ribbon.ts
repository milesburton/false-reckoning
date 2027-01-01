import { pointOf, turn } from '../sim/sphere.ts';

export interface Ribbon {
  /** The compass direction in the middle of the picture, and degrees from there to its edge. */
  readonly facing: number;
  readonly reach: number;
  readonly course: number;
  /** Where the wind comes from. */
  readonly wind: number;
  /** Directions in which land can be seen. */
  readonly lands: readonly number[];
}

/** A strip of compass along the top of the view from the ship. */
export const drawRibbon = (
  pen: CanvasRenderingContext2D,
  width: number,
  height: number,
  ribbon: Ribbon,
): void => {
  const { facing, reach, course, wind, lands } = ribbon;
  const middle = width / 2;
  const across = (bearing: number): number | undefined => {
    const off = turn(bearing - facing + 180) - 180;
    return Math.abs(off) < reach
      ? middle + (Math.tan((off * Math.PI) / 180) / Math.tan((reach * Math.PI) / 180)) * middle
      : undefined;
  };
  pen.clearRect(0, 0, width, height);
  pen.fillStyle = 'rgb(247 236 208 / 0.86)';
  pen.fillRect(0, 0, width, height);
  pen.fillStyle = 'rgb(138 98 56)';
  pen.fillRect(0, height - 2, width, 2);
  pen.textAlign = 'center';
  for (const land of lands) {
    const [from, to] = [across(land - 11.25) ?? 0, across(land + 11.25) ?? width];
    if (across(land) === undefined) continue;
    pen.fillStyle = 'rgb(122 92 40 / 0.55)';
    pen.fillRect(from, height - 9, to - from, 7);
  }
  pen.font = '600 13px Georgia, serif';
  for (let bearing = 0; bearing < 360; bearing += 11.25) {
    const x = across(bearing);
    if (x === undefined) continue;
    const named = bearing % 45 === 0;
    pen.fillStyle = named ? 'rgb(58 36 24)' : 'rgb(58 36 24 / 0.45)';
    pen.fillRect(x - 0.5, height - (named ? 12 : 8), 1, named ? 10 : 6);
    if (named) pen.fillText(pointOf(bearing), x, 15);
  }
  const mark = (bearing: number, colour: string, word: string, down: boolean): void => {
    const x = across(bearing);
    if (x === undefined) return;
    const [tip, base] = down ? [height - 3, height - 14] : [height - 14, height - 3];
    pen.fillStyle = colour;
    pen.beginPath();
    pen.moveTo(x, tip);
    pen.lineTo(x - 6, base);
    pen.lineTo(x + 6, base);
    pen.fill();
    pen.font = 'italic 12px Georgia, serif';
    pen.textAlign = x > width - 60 ? 'right' : 'left';
    pen.fillText(word, x + (x > width - 60 ? -9 : 9), height - 5);
    pen.textAlign = 'center';
  };
  mark(wind, 'rgb(47 93 107)', 'wind', true);
  mark(course, 'rgb(140 47 34)', 'course', false);
};
