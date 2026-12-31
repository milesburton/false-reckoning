import type { Place } from '../content/places.ts';
import { type Frame, turned, vectorOf } from './globe.ts';

const RAD = Math.PI / 180;
/** Squares along each side of a patch. */
export const SQUARES = 48;
const ROOT = 45;
/** The finest patch. Its squares are about as small as the height data. */
const FINEST = ROOT / 2 ** 4;

/** A piece of the Earth: its west and south edges and its width, in degrees. */
export type Patch = readonly [west: number, south: number, size: number];

const ROOTS: readonly Patch[] = Array.from({ length: 32 }, (_, i) => [
  (i % 8) * ROOT - 180,
  Math.floor(i / 8) * ROOT - 90,
  ROOT,
]);

/** Could any of it be on screen? Errs towards yes. Mountains stand a little above the ball, hence the margin. */
const isSeen = (frame: Frame, [west, south, size]: Patch): boolean => {
  const middle: Place = [south + size / 2, west + size / 2];
  const reach = Math.min(1, size * RAD * 0.75) + 0.03;
  const [right, up, near] = turned(frame, vectorOf(middle));
  if (near < -reach) return false;
  const [x, y] = [frame.middle[0] + right * frame.radius, frame.middle[1] - up * frame.radius];
  const margin = reach * frame.radius;
  return x > -margin && x < frame.width + margin && y > -margin && y < frame.height + margin;
};

/** Splits what can be seen until no square is wider than so many pixels, or the height data runs out. */
export const patchesFor = (
  frame: Frame,
  widest: number,
  patches: readonly Patch[] = ROOTS,
): readonly Patch[] =>
  patches.flatMap((patch) => {
    if (!isSeen(frame, patch)) return [];
    const [west, south, size] = patch;
    if (size <= FINEST || (size * RAD * frame.radius) / SQUARES <= widest) return [patch];
    const half = size / 2;
    return patchesFor(frame, widest, [
      [west, south, half],
      [west + half, south, half],
      [west, south + half, half],
      [west + half, south + half, half],
    ]);
  });

/** One patch, from 0 to 1 each way. The third number is 1 on a hem that hangs down and hides cracks between patches. */
export const grid = (): { readonly corners: Float32Array; readonly triangles: Uint16Array } => {
  const wide = SQUARES + 3;
  const along = (i: number) => Math.min(SQUARES, Math.max(0, i - 1)) / SQUARES;
  const isHem = (i: number) => i === 0 || i === wide - 1;
  const corners = Array.from({ length: wide * wide }, (_, i) => {
    const [x, y] = [i % wide, Math.floor(i / wide)];
    return [along(x), along(y), isHem(x) || isHem(y) ? 1 : 0];
  }).flat();
  const triangles = Array.from({ length: (wide - 1) ** 2 }, (_, i) => {
    const at = Math.floor(i / (wide - 1)) * wide + (i % (wide - 1));
    return [at, at + 1, at + wide, at + 1, at + wide + 1, at + wide];
  }).flat();
  return { corners: new Float32Array(corners), triangles: new Uint16Array(triangles) };
};
