/** Ships a backer might offer. Each gives something up. All figures are invented. */
export const SHIPS = {
  plain: {
    name: 'A plain, sound ship',
    about: 'Nothing special, and nothing wrong with her',
    hold: 11.5,
    pace: 1,
    wear: 1,
    purse: 410,
  },
  roomy: {
    name: 'A roomy ship',
    about: 'Holds more, but sails a little slower',
    hold: 13.5,
    pace: 0.97,
    wear: 1,
    purse: 430,
  },
  quick: {
    name: 'A quick, narrow ship',
    about: 'Sails faster, but holds less',
    hold: 10.6,
    pace: 1.06,
    wear: 1,
    purse: 405,
  },
  old: {
    name: 'An old, cheap ship',
    about: 'Nothing wrong with her yet, but she wears out far faster',
    hold: 11.5,
    pace: 1,
    wear: 1.7,
    purse: 415,
  },
} as const;
export type ShipId = keyof typeof SHIPS;
export const SHIP_IDS = Object.keys(SHIPS) as readonly ShipId[];
