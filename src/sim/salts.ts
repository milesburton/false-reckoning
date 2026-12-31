/** One number for each use of chance, so that no two uses move together. Never reuse one. */
export const SALT = {
  firstName: 1,
  lastName: 2,
  health: 3,
  reserves: 4,
  windSpeed: 5,
  windTurn: 6,
  storm: 7,
  logError: 8,
  driftNorth: 9,
  driftEast: 10,
  sky: 11,
  sight: 12,
  fever: 13,
  feverLength: 14,
  overboard: 15,
  rain: 16,
} as const;
