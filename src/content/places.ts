/** Latitude and longitude in degrees, north and east positive. */
export type Place = readonly [number, number];
export type TownId = 'palos' | 'gomera' | 'madeira' | 'azores' | 'cape-verde' | 'bristol' | 'kinsale';

export interface Town {
  readonly name: string;
  readonly at: Place;
  /** Prices compared with home. Invented. */
  readonly dear: number;
}

/** Harbours marked just off the coast, where a ship can lie. New ones go last, since people are numbered by harbour. */
export const PLACES: Readonly<Record<TownId, Town>> = {
  palos: { name: 'Palos', at: [36.95, -7.0], dear: 1 },
  gomera: { name: 'La Gomera, Canary Islands', at: [27.98, -17.4], dear: 1.2 },
  madeira: { name: 'Madeira', at: [32.55, -16.9], dear: 1.5 },
  azores: { name: 'Santa Maria, Azores', at: [36.78, -25.15], dear: 1.5 },
  'cape-verde': { name: 'Santiago, Cape Verde', at: [14.85, -23.5], dear: 1.6 },
  // Out in the channel, below the river, where there is room to sail.
  bristol: { name: 'Bristol', at: [51.35, -3.5], dear: 1 },
  kinsale: { name: 'Kinsale, Ireland', at: [51.55, -8.5], dear: 1.2 },
};
export const TOWN_IDS = Object.keys(PLACES) as readonly TownId[];
