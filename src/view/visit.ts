/** Going aboard by itself when there is something to see, and back to the chart afterwards. */
export interface Visit {
  /** Why she is being looked at, if nobody asked to. */
  readonly why?: 'land' | 'storm';
  /** Seconds aboard so far. */
  readonly spent: number;
  /** Somebody went back to the chart by hand, so it is not done again on this voyage. */
  readonly refused: boolean;
  /** What there was to see last time. */
  readonly land: boolean;
  readonly storm: boolean;
}
export interface Moment {
  readonly land: boolean;
  readonly storm: boolean;
  /** Already looking from the ship. */
  readonly aboard: boolean;
  /** Seconds that one day lasts. */
  readonly day: number;
}
/** Every voyage begins in port, which is not a landfall. */
export const AT_HOME: Visit = { spent: 0, refused: false, land: true, storm: false };
/** The least time aboard, in seconds. Anything shorter is only a flash. */
export const STAY = 7;
/** Days shorter than this go by too fast to watch a storm. */
const WATCHABLE = 0.9;

const without = ({ why: _, ...rest }: Visit): Visit => rest;

export const visited = (before: Visit, now: Moment, seconds: number): Visit => {
  const seen = { ...before, land: now.land, storm: now.storm };
  if (before.why) {
    // Somebody has gone back to the chart.
    if (!now.aboard) return { ...without(seen), refused: true };
    const spent = before.spent + seconds;
    const over = !(now.land || now.storm) && spent >= STAY;
    return over ? without(seen) : { ...seen, spent };
  }
  if (before.refused || now.aboard) return seen;
  if (now.land && !before.land) return { ...seen, why: 'land', spent: 0 };
  if (now.storm && !before.storm && now.day >= WATCHABLE) return { ...seen, why: 'storm', spent: 0 };
  return seen;
};
/** Somebody has chosen the view from the ship for themselves, so it is no longer a visit. */
export const chosen = (visit: Visit): Visit => without(visit);
