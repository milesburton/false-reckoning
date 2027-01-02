import { GOODS } from '../content/goods.ts';
import { SKILLS, TEMPERS, WANTS } from '../content/people.ts';
import { PLACES } from '../content/places.ts';
import { isPort } from '../content/ports.ts';
import { SHIPS } from '../content/ships.ts';
import { SHORES } from '../content/shores.ts';
import { YEARS } from '../weather-format.ts';
import type { Atlas } from './atlas.ts';
import { CARDS } from './cards.ts';
import { TALES } from './mood.ts';
import type { Voyage } from './types.ts';

export const SAVE_VERSION = 4;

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

const isTie = (t: unknown): boolean =>
  isRecord(t) && isPlace(t.between) && (t.kind === 'friends' || t.kind === 'grudge');

const isRecordOfPast = (value: unknown): value is Loose =>
  isRecord(value) &&
  numbers(value, 'voyages', 'returned') &&
  Array.isArray(value.winds) &&
  value.winds.every((w) => numbers(w, 'month', 'east', 'north', 'days') && isPlace((w as Loose).at)) &&
  Array.isArray(value.rumours) &&
  value.rumours.every((r) => numbers(r, 'course', 'month') && isTown((r as Loose).from));
const isCharts = (value: unknown): boolean => isRecordOfPast(value) && isPlaces(value.land);
const isAtlas = (value: unknown): value is Atlas =>
  isRecordOfPast(value) &&
  Array.isArray(value.coast) &&
  value.coast.every((c) => numbers(c, 'weight') && isPlace((c as Loose).square) && isPlace((c as Loose).at));

const isVoyage = (value: unknown): value is Voyage =>
  isRecord(value) &&
  numbers(
    value,
    'seed',
    'day',
    'leaves',
    'coastDoubt',
    'course',
    'money',
    'hull',
    'sails',
    'logged',
    'told',
    'unrestSince',
    'lastCard',
  ) &&
  (value.year === undefined || YEARS.some((year) => year === value.year)) &&
  (value.port === undefined || isPort(value.port)) &&
  isPlace(value.truth) &&
  isPlaces(value.trueTrack) &&
  isPlaces(value.track) &&
  isPlaces(value.coast) &&
  isPlaces(value.surveyed) &&
  Array.isArray(value.landings) &&
  value.landings.every((id) => Object.hasOwn(SHORES, String(id))) &&
  Array.isArray(value.winds) &&
  value.winds.every((w) => numbers(w, 'month', 'east', 'north') && isPlace((w as Loose).at)) &&
  Object.hasOwn(SHIPS, String(value.ship)) &&
  isCharts(value.charts) &&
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
  (value.ties === undefined || (Array.isArray(value.ties) && value.ties.every(isTie))) &&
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

const ATLAS_VERSION = 1;
export const serialise = (voyage: Voyage): string => JSON.stringify({ version: SAVE_VERSION, voyage });
export const serialiseAtlas = (atlas: Atlas): string => JSON.stringify({ version: ATLAS_VERSION, atlas });

const opened = <T>(text: string, version: number, key: string, is: (value: unknown) => value is T) => {
  try {
    const saved: unknown = JSON.parse(text);
    if (!isRecord(saved) || saved.version !== version) return undefined;
    const value = saved[key];
    return is(value) ? value : undefined;
  } catch {
    return undefined;
  }
};
/** What was saved, or nothing if the text is damaged or from another version of the game. */
export const deserialise = (text: string): Voyage | undefined => {
  const voyage = opened(text, SAVE_VERSION, 'voyage', isVoyage);
  // Voyages saved before people had friends and enemies hold no ties.
  return voyage && { ...voyage, ties: voyage.ties ?? [] };
};
export const deserialiseAtlas = (text: string): Atlas | undefined =>
  opened(text, ATLAS_VERSION, 'atlas', isAtlas);
