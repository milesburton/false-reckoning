import { SHIPS, type ShipId } from '../content/ships.ts';
import { angleBetween } from './sphere.ts';
import type { Canvas } from './types.ts';
import type { Wind } from './winds.ts';

/** Kilograms in a cubic metre. */
const [AIR, WATER] = [1.2, 1025];
/** The share of her sail that is up. */
const SPREAD: Readonly<Record<Canvas, number>> = { easy: 0.55, plain: 1, press: 1.3 };
/** Metres a second from which the crew take sail in, so that the push on it grows no more. */
const REEF = 9;
/** The share left up in a storm. */
const STORM_SAIL = 0.14;
/** How much the water drags at a wooden hull with weed on it. */
const SKIN = 0.0058;
/** What is left of her speed when the wind is too far ahead: she beats to and fro and gains almost nothing. */
const BEATING = 0.09;
const RAD = Math.PI / 180;

/** Degrees off the wind, and how hard a sail pushes her forwards there. */
const PUSH = [
  [35, 0],
  [50, 0.34],
  [70, 0.75],
  [90, 1.05],
  [120, 1.25],
  [150, 1.2],
  [180, 1.05],
] as const;
const pushAt = (angle: number): number => {
  const next = PUSH.findIndex(([at]) => at >= angle);
  if (next <= 0) return next === 0 ? 0 : (PUSH[PUSH.length - 1]?.[1] ?? 0);
  const [[a, low], [b, high]] = [PUSH[next - 1], PUSH[next]] as [
    readonly [number, number],
    readonly [number, number],
  ];
  return low + ((high - low) * (angle - a)) / (b - a);
};

/** Newtons forwards, at a speed, with the wind so many degrees off the bow. She feels her own movement as wind from ahead. */
const pull = (area: number, metres: number, angle: number, speed: number): number => {
  const [ahead, aside] = [metres * Math.cos(angle * RAD) + speed, metres * Math.sin(angle * RAD)];
  const felt = Math.abs(Math.atan2(aside, ahead)) / RAD;
  return 0.5 * AIR * area * (ahead ** 2 + aside ** 2) * pushAt(felt);
};
/** Newtons backwards. A hull cannot easily outrun the wave she makes, which is as long as she is. */
const drag = (ship: ShipId, speed: number): number => {
  const { long, wide, deep, round } = SHIPS[ship];
  const wet = 1.7 * long * deep + 0.48 * long * wide;
  const wave = 1.25 * Math.sqrt(long);
  return 0.5 * WATER * wet * SKIN * round * speed ** 2 * (1 + 2.5 * (speed / wave) ** 4);
};

/** Metres a second with a full crew and sound sails: the speed at which the push and the drag are equal. */
export const speedFor = (ship: ShipId, canvas: Canvas, course: number, wind: Wind): number => {
  const off = angleBetween(course, wind.from);
  const { near, sail } = SHIPS[ship];
  const up = wind.kind === 'storm' ? STORM_SAIL : Math.min(1, (REEF / Math.max(1, wind.metres)) ** 2);
  const settle = (angle: number): number => {
    let [low, high] = [0, 12];
    for (let i = 0; i < 14; i++) {
      const speed = (low + high) / 2;
      if (pull(sail * SPREAD[canvas] * up, wind.metres, angle, speed) > drag(ship, speed)) low = speed;
      else high = speed;
    }
    return low;
  };
  return off < near ? settle(110) * BEATING : settle(off);
};
/** How well each course sails next to her best, from 0 to about 1. */
export const driveIn = (ship: ShipId, wind: Wind): ((course: number) => number) => {
  const best = speedFor(ship, 'plain', wind.from + 120, wind);
  return (course) => speedFor(ship, 'plain', course, wind) / best;
};
