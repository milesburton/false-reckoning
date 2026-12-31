/** How hard to work on the Earth: 1 is full detail, and each step up is half the detail each way. */
export interface Pace {
  readonly ease: number;
  /** Recent seconds for each picture, the newest counting most. */
  readonly mean: number;
}
export const FULL: Pace = { ease: 1, mean: 1 / 60 };
export const EASIEST = 8;
/** Slower than this and it looks broken. */
const SLOW = 0.07;

/** Two slow pictures in a row are enough, but one is forgiven.
 * Learns from the time the last picture took. It never goes back up, so that the picture does not flicker between two. */
export const paced = ({ ease, mean }: Pace, seconds: number): Pace => {
  const now = mean * 0.75 + Math.min(0.2, seconds) * 0.25;
  return now > SLOW && ease < EASIEST ? { ease: ease * 2, mean: FULL.mean } : { ease, mean: now };
};
