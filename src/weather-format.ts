/** How a voyage's worth of recorded weather is laid out: shared by the game and the tool that writes the files. */
export const GRID = { south: -39, west: -99, step: 3, high: 35, wide: 40 } as const;
export const SPOTS = GRID.high * GRID.wide;
/** Days in a file. The first is 1 March, the earliest a ship may leave. */
export const DAYS = 456;
/** One byte each: wind to the east, wind to the north, how much stronger it blew at its height, cloud, and rain. */
export const KINDS = 5;
export const LENGTH = DAYS * SPOTS * KINDS;
export const YEARS = [1960, 1965, 1970, 1975, 1980, 1985, 1990, 1995, 2000, 2005, 2010, 2015, 2020] as const;

/** Millimetres in a day at which each step of rain begins. */
const RAIN = [0, 1, 3, 6, 12, 25] as const;
const MIDDLE = 128;
const byte = (n: number): number => Math.max(0, Math.min(255, Math.round(n)));
/** Coarse steps, which pack to half the size: whole metres a second, and quarters of the sky. */
export const packed = {
  wind: (speed: number): number => byte(speed + MIDDLE),
  /** How much stronger the strongest wind was than the day's average. */
  gust: (speed: number): number => byte(speed),
  cloud: (share: number): number => byte(share * 4),
  rain: (mm: number): number => RAIN.findLastIndex((least) => mm >= least),
};
export const unpacked = {
  wind: (n: number): number => n - MIDDLE,
  gust: (n: number): number => n,
  cloud: (n: number): number => n / 4,
  rain: (n: number): number => RAIN[n] ?? 0,
};
