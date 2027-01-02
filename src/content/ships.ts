/** Ships a backer might offer. Each gives something up. All figures are invented, but each kind was real: see docs/.../reference/ships.md. */
export const SHIPS = {
  plain: {
    name: 'A plain, sound ship',
    kind: 'A caravel with square sails',
    about: 'Nothing special, and nothing wrong with her',
    hold: 11.5,
    pace: 1,
    wear: 1,
    purse: 410,
  },
  roomy: {
    name: 'A roomy ship',
    kind: 'A small nao, round and high at the ends',
    about: 'Holds more, but sails a little slower',
    hold: 13.5,
    pace: 0.97,
    wear: 1,
    purse: 430,
  },
  quick: {
    name: 'A quick, narrow ship',
    kind: 'A caravel with slanting lateen sails',
    about: 'Sails faster, but holds less',
    hold: 10.6,
    pace: 1.06,
    wear: 1,
    purse: 405,
  },
  old: {
    name: 'An old, cheap ship',
    kind: 'A patched caravel with four masts',
    about: 'Nothing wrong with her yet, but she wears out far faster',
    hold: 11.5,
    pace: 1,
    wear: 1.7,
    purse: 415,
  },
} as const;
export type ShipId = keyof typeof SHIPS;
export const SHIP_IDS = Object.keys(SHIPS) as readonly ShipId[];
