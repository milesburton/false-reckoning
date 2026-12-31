import { GOODS } from '../content/goods.ts';
import { SKILLS, TEMPERS, WANTS } from '../content/people.ts';
import { PLACES } from '../content/places.ts';
import { CARDS } from './cards.ts';
import { TALES } from './mood.ts';
import type { Voyage } from './types.ts';

export const SAVE_VERSION = 2;

type Loose = Readonly<Record<string, unknown>>;
const isRecord = (value: unknown): value is Loose =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isPlace = (value: unknown): boolean =>
  Array.isArray(value) && value.length === 2 && value.every(Number.isFinite);
const isPlaces = (value: unknown): boolean => Array.isArray(value) && value.every(isPlace);
const isTown = (value: unknown): boolean => typeof value === 'string' && Object.hasOwn(PLACES, value);
const numbers = (value: unknown, ...keys: readonly string[]): boolean =>
  isRecord(value) && keys.every((key) => Number.isFinite(value[key]));

const isSailor = (s: unknown): boolean =>
  isRecord(s) &&
  numbers(s, 'id', 'health', 'reserves', 'fever', 'trust', 'fear') &&
  typeof s.name === 'string' &&
  Object.hasOwn(SKILLS, String(s.skill)) &&
  Object.hasOwn(TEMPERS, String(s.temper)) &&
  Object.hasOwn(WANTS, String(s.want));

const isVoyage = (value: unknown): value is Voyage =>
  isRecord(value) &&
  numbers(
    value,
    'seed',
    'day',
    'course',
    'money',
    'hull',
    'sails',
    'logged',
    'told',
    'unrestSince',
    'lastCard',
  ) &&
  isPlace(value.truth) &&
  isPlaces(value.trueTrack) &&
  isPlaces(value.track) &&
  isPlaces(value.coast) &&
  isRecord(value.reckoning) &&
  isPlace(value.reckoning.at) &&
  numbers(value.reckoning.north, 'miles', 'days', 'start') &&
  numbers(value.reckoning.east, 'miles', 'days', 'start') &&
  (value.ashore === undefined || value.ashore === 'new' || isTown(value.ashore)) &&
  (value.sight === undefined || (isRecord(value.sight) && Array.isArray(value.sight.bearings))) &&
  (value.found === undefined || (isRecord(value.found) && isPlace(value.found.at))) &&
  (value.ended === undefined || (isRecord(value.ended) && typeof value.ended.text === 'string')) &&
  Array.isArray(value.stores) &&
  value.stores.every((b) => numbers(b, 'amount', 'day') && Object.hasOwn(GOODS, String(b.good))) &&
  Array.isArray(value.crew) &&
  value.crew.every(isSailor) &&
  (value.card === undefined || (isRecord(value.card) && Object.hasOwn(CARDS, String(value.card.id)))) &&
  Object.hasOwn(TALES, String(value.tale)) &&
  ['quiet', 'muttering', 'demand'].includes(String(value.unrest)) &&
  Array.isArray(value.promises) &&
  value.promises.every((p) => numbers(p, 'by')) &&
  Array.isArray(value.signed) &&
  Array.isArray(value.seen) &&
  ['easy', 'plain', 'press'].includes(String(value.canvas)) &&
  ['full', 'short', 'half'].includes(String(value.ration)) &&
  Array.isArray(value.called) &&
  value.called.every(isTown) &&
  Array.isArray(value.log) &&
  isRecord(value.deaths);

export const serialise = (voyage: Voyage): string => JSON.stringify({ version: SAVE_VERSION, voyage });

/** The saved voyage, or nothing if the text is damaged or from another version of the game. */
export const deserialise = (text: string): Voyage | undefined => {
  try {
    const saved: unknown = JSON.parse(text);
    return isRecord(saved) && saved.version === SAVE_VERSION && isVoyage(saved.voyage)
      ? saved.voyage
      : undefined;
  } catch {
    return undefined;
  }
};
