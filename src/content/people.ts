import type { TownId } from './places.ts';

/** Made-up people. Names are put together by chance, and none is meant to be a real sailor. */
const SPANISH = [
  [
    'Juan',
    'Pedro',
    'Diego',
    'Alonso',
    'Martín',
    'Luis',
    'Andrés',
    'Antonio',
    'Francisco',
    'Gonzalo',
    'Tomás',
    'Miguel',
    'Domingo',
    'Esteban',
    'Mateo',
    'Lope',
  ],
  [
    'de Moguer',
    'de Lepe',
    'de Cádiz',
    'Romero',
    'Vargas',
    'Medel',
    'Ortiz',
    'Calvo',
    'Bravo',
    'Rubio',
    'Serrano',
    'Delgado',
    'Molina',
    'Prieto',
    'Herrero',
    'Cano',
  ],
] as const;
const BRITISH_AND_IRISH = [
  [
    'John',
    'William',
    'Thomas',
    'Robert',
    'Richard',
    'Hugh',
    'Walter',
    'Nicholas',
    'Henry',
    'Philip',
    'Stephen',
    'Roger',
    'Simon',
    'Davy',
    'Maurice',
    'Patrick',
  ],
  [
    'Baker',
    'Carver',
    'Fisher',
    'Hooper',
    'Pryce',
    'Webb',
    'Wood',
    'Turner',
    'Shepherd',
    'Mason',
    'Hart',
    'Tyler',
    'Roche',
    'Barry',
    'Morgan',
    'Vaughan',
  ],
] as const;
/** First and last names for people met in a harbour. */
export const namesIn = (town: TownId): readonly [readonly string[], readonly string[]] =>
  town === 'bristol' || town === 'kinsale' ? BRITISH_AND_IRISH : SPANISH;

export type Skill = 'sailor' | 'pilot' | 'carpenter' | 'cook' | 'surgeon' | 'lookout';
export type Temper = 'steady' | 'bold' | 'fearful' | 'proud';
export type Want = 'home' | 'glory' | 'money' | 'food';

/** Fees are in ducats, paid once on signing. Sailors, pilots and surgeons follow real pay; the rest are guesses. See docs, history. */
export const SKILLS: Readonly<
  Record<Skill, { readonly name: string; readonly fee: number; readonly use: string }>
> = {
  sailor: { name: 'Sailor', fee: 11, use: 'Works the ship' },
  pilot: {
    name: 'Pilot',
    fee: 21,
    use: 'Reads the stars better and more often, but can tell when your count is false',
  },
  carpenter: { name: 'Carpenter', fee: 14, use: 'Mends more with each load of timber' },
  cook: { name: 'Cook', fee: 12, use: 'Better meals keep people on your side' },
  surgeon: { name: 'Surgeon', fee: 16, use: 'Helps the sick recover' },
  lookout: { name: 'Lookout', fee: 13, use: 'Sees signs of land, and people in the water' },
};
export const TEMPERS: Readonly<
  Record<Temper, { readonly fear: number; readonly hurt: number; readonly about: string }>
> = {
  steady: { fear: 0.85, hurt: 0.9, about: 'steady' },
  bold: { fear: 0.65, hurt: 1, about: 'bold' },
  fearful: { fear: 1.35, hurt: 1, about: 'easily frightened' },
  proud: { fear: 1, hurt: 1.45, about: 'proud, and slow to forgive' },
};
export const WANTS: Readonly<Record<Want, string>> = {
  home: 'has a family waiting',
  glory: 'wants to be first to see new land',
  money: 'is here for the money',
  food: 'will put up with anything but hunger',
};
