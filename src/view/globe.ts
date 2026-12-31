import type { Place } from '../content/places.ts';

/** A point on a ball of radius 1: towards 0° east, towards 90° east, and towards the north pole. */
export type Vector = readonly [number, number, number];
const RAD = Math.PI / 180;

export const vectorOf = ([lat, lon]: Place): Vector => {
  const flat = Math.cos(lat * RAD);
  return [flat * Math.cos(lon * RAD), flat * Math.sin(lon * RAD), Math.sin(lat * RAD)];
};

/** Where the globe is seen from, and how large: 1 just fills the space. */
export interface Camera {
  readonly at: Place;
  readonly size: number;
}
/** The globe as it lies on the screen, in pixels. */
export interface Frame {
  readonly width: number;
  readonly height: number;
  readonly middle: readonly [number, number];
  readonly radius: number;
  readonly at: Place;
  readonly turn: {
    readonly sinLat: number;
    readonly cosLat: number;
    readonly sinLon: number;
    readonly cosLon: number;
  };
}
/** Space covered by panels at each side. */
export interface Room {
  readonly width: number;
  readonly height: number;
  readonly left: number;
  readonly top: number;
  readonly bottom: number;
}

export const frameOf = ({ width, height, left, top, bottom }: Room, { at, size }: Camera): Frame => {
  const [wide, high] = [Math.max(40, width - left), Math.max(40, height - top - bottom)];
  return {
    width,
    height,
    middle: [left + wide / 2, top + high / 2],
    radius: (Math.min(wide, high) / 2) * size,
    at,
    turn: {
      sinLat: Math.sin(at[0] * RAD),
      cosLat: Math.cos(at[0] * RAD),
      sinLon: Math.sin(at[1] * RAD),
      cosLon: Math.cos(at[1] * RAD),
    },
  };
};

/** Right, up and towards the viewer, from -1 to 1. Behind the globe the last is below 0. */
export const turned = ({ turn }: Frame, [x, y, z]: Vector): Vector => {
  const towards = x * turn.cosLon + y * turn.sinLon;
  return [
    y * turn.cosLon - x * turn.sinLon,
    z * turn.cosLat - towards * turn.sinLat,
    towards * turn.cosLat + z * turn.sinLat,
  ];
};
const pixel = ({ middle, radius }: Frame, right: number, up: number): readonly [number, number] => [
  middle[0] + right * radius,
  middle[1] - up * radius,
];

/** Where a place is on the screen, or nothing if it is round the back. */
export const project = (frame: Frame, place: Place): readonly [number, number] | undefined => {
  const [right, up, near] = turned(frame, vectorOf(place));
  return near > 0 ? pixel(frame, right, up) : undefined;
};

/** The place under a point on the screen, or nothing if the point misses the globe. */
export const placeAt = (frame: Frame, x: number, y: number): Place | undefined => {
  const [right, up] = [(x - frame.middle[0]) / frame.radius, (frame.middle[1] - y) / frame.radius];
  const near = 1 - right * right - up * up;
  if (near < 0) return undefined;
  const depth = Math.sqrt(near);
  const { sinLat, cosLat } = frame.turn;
  const lon = frame.at[1] + Math.atan2(right, depth * cosLat - up * sinLat) / RAD;
  return [Math.asin(Math.min(1, Math.max(-1, up * cosLat + depth * sinLat))) / RAD, east(lon)];
};
/** Longitude from -180 to 180. */
export const east = (lon: number): number => ((((lon + 180) % 360) + 360) % 360) - 180;

type Point = readonly [number, number];
export interface Outlines {
  /** Lines to draw: the part of each coast on the near side. */
  readonly coasts: readonly (readonly Point[])[];
  /** Shapes to fill. Land that runs over the edge is closed along the rim, given as angles to sweep clockwise. */
  readonly shapes: readonly (readonly {
    readonly line: readonly Point[];
    readonly rim?: readonly [number, number];
  }[])[];
}

interface Chain {
  readonly line: readonly Point[];
  /** Screen angles, clockwise from the right, where it comes over the rim and goes back. */
  readonly from: number;
  readonly to: number;
}
const FULL = Math.PI * 2;
const clockwise = (from: number, to: number): number => (((to - from) % FULL) + FULL) % FULL;

/** Cuts outlines at the rim. They must run clockwise, with lakes the other way, as Natural Earth's do. */
export const outlinesOf = (frame: Frame, rings: readonly (readonly Vector[])[]): Outlines => {
  const whole: Point[][] = [];
  const chains: Chain[] = [];
  for (const ring of rings) {
    const points = ring.map((v) => turned(frame, v));
    const start = points.findIndex(([, , near], i) => near > 0 && (points.at(i - 1) as Vector)[2] <= 0);
    if (start < 0) {
      if ((points[0]?.[2] ?? 0) > 0) whole.push(points.map(([right, up]) => [...pixel(frame, right, up)]));
      continue;
    }
    let line: Point[] = [];
    let from = 0;
    for (let i = 0; i < points.length; i++) {
      const now = points[(start + i) % points.length] as Vector;
      const before = points[(start + i - 1 + points.length) % points.length] as Vector;
      if (now[2] > 0 !== before[2] > 0) {
        const share = before[2] / (before[2] - now[2]);
        const [right, up] = [
          before[0] + (now[0] - before[0]) * share,
          before[1] + (now[1] - before[1]) * share,
        ];
        const angle = Math.atan2(-up, right);
        const rim = pixel(frame, Math.cos(angle), -Math.sin(angle));
        if (now[2] > 0) {
          line = [rim];
          from = angle;
        } else chains.push({ line: [...line, rim], from, to: angle });
      }
      if (now[2] > 0) line.push(pixel(frame, now[0], now[1]));
    }
  }
  const shapes: { line: readonly Point[]; rim?: readonly [number, number] }[][] = whole.map((line) => [
    { line },
  ]);
  const left = new Set(chains);
  for (const first of chains) {
    if (!left.has(first)) continue;
    const shape: { line: readonly Point[]; rim: readonly [number, number] }[] = [];
    for (let chain: Chain | undefined = first; chain && left.has(chain); ) {
      left.delete(chain);
      const { line, to }: Chain = chain;
      // Land lies to the right of its coast, so follow the rim clockwise to the next coast that comes over it.
      const next: Chain = chains.reduce((best, c) =>
        clockwise(to, c.from) < clockwise(to, best.from) ? c : best,
      );
      shape.push({ line, rim: [to, next.from] });
      chain = next;
    }
    shapes.push(shape);
  }
  return {
    coasts: [...whole.map((line) => [...line, line[0] as Point]), ...chains.map((c) => c.line)],
    shapes,
  };
};

type Box = readonly [left: number, top: number, right: number, bottom: number];
/** Where to write a name beside its place without covering another, or nothing if there is no room. */
export const spotFor = (
  [x, y]: Point,
  wide: number,
  taken: readonly Box[],
): { readonly at: Point; readonly box: Box } | undefined => {
  const tries: readonly Point[] = [
    [x + 7, y + 4],
    [x - 7 - wide, y + 4],
    [x - wide / 2, y + 19],
    [x - wide / 2, y - 9],
  ];
  return tries
    .map((at) => ({ at, box: [at[0], at[1] - 12, at[0] + wide, at[1] + 4] as const }))
    .find(({ box }) => taken.every((b) => box[2] < b[0] || box[0] > b[2] || box[3] < b[1] || box[1] > b[3]));
};

/** Never closer in than this many degrees from side to middle, so that it always looks like a globe. */
const NARROWEST = 46;
/** A view that takes in some places. */
export const cameraFor = (places: readonly Place[]): Camera => {
  const [lats, lons] = [places.map((p) => p[0]), places.map((p) => p[1])];
  const at: Place = [
    (Math.min(...lats) + Math.max(...lats)) / 2,
    (Math.min(...lons) + Math.max(...lons)) / 2,
  ];
  const middle = vectorOf(at);
  const nearest = Math.min(
    ...places.map(vectorOf).map(([x, y, z]) => x * middle[0] + y * middle[1] + z * middle[2]),
  );
  const reach = Math.acos(Math.min(1, Math.max(0, nearest))) / RAD + 5;
  return { at, size: sized(0.96 / Math.sin(Math.min(90, Math.max(NARROWEST, reach)) * RAD)) };
};

const sized = (size: number): number => Math.min(16, Math.max(0.7, size));
export const zoomed = ({ at, size }: Camera, by: number): Camera => ({ at, size: sized(size * by) });
/** Turns the globe as if dragged by a finger. */
export const dragged = (camera: Camera, { radius }: Frame, right: number, down: number): Camera => {
  const [lat, lon] = camera.at;
  const upright = Math.max(0.25, Math.cos(lat * RAD));
  return {
    ...camera,
    at: [Math.min(85, Math.max(-85, lat + down / radius / RAD)), east(lon - right / radius / RAD / upright)],
  };
};

/** Part of the way from one view to another, the short way round. */
export const between = (from: Camera, to: Camera, share: number): Camera => {
  const [north, across] = [to.at[0] - from.at[0], east(to.at[1] - from.at[1])];
  if (Math.hypot(north, across) < 0.02 && Math.abs(to.size / from.size - 1) < 0.002) return to;
  return {
    at: [from.at[0] + north * share, east(from.at[1] + across * share)],
    size: from.size * (to.size / from.size) ** share,
  };
};
