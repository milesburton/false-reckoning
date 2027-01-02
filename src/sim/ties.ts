import type { PortId } from '../content/ports.ts';
import { onTheQuay } from './crew.ts';
import { withLog } from './log.ts';
import { clamp, hash, pick } from './random.ts';
import { SALT } from './salts.ts';
import type { Sailor, Tie, Voyage } from './types.ts';

type Bound = Pick<Voyage, 'crew' | 'ties'>;
type Id = number | undefined;

const joins = ({ between: [a, b] }: Tie, one: Id, two: Id): boolean =>
  (a === one && b === two) || (a === two && b === one);
export const tieOf = ({ ties }: Pick<Voyage, 'ties'>, one: Id, two: Id): Tie['kind'] | undefined =>
  ties.find((t) => joins(t, one, two))?.kind;
/** Ids of everyone tied to somebody in one way, aboard or not. */
export const tiedTo = ({ ties }: Pick<Voyage, 'ties'>, id: Id, kind: Tie['kind']): readonly number[] =>
  ties.flatMap((t) =>
    t.kind !== kind ? [] : t.between[0] === id ? [t.between[1]] : t.between[1] === id ? [t.between[0]] : [],
  );
const aboard = (v: Bound, id: Id, kind: Tie['kind']): readonly Sailor[] => {
  const ids = tiedTo(v, id, kind);
  return v.crew.filter((s) => ids.includes(s.id));
};
export const friendsOf = (v: Bound, id: Id): readonly Sailor[] => aboard(v, id, 'friends');
export const foesOf = (v: Bound, id: Id): readonly Sailor[] => aboard(v, id, 'grudge');

export const untied = (v: Voyage, one: Id, two: Id): Voyage => ({
  ...v,
  ties: v.ties.filter((t) => !joins(t, one, two)),
});
/** Two people are only ever one thing to each other, so a new tie replaces the old one. */
export const tied = (v: Voyage, one: Id, two: Id, kind: Tie['kind']): Voyage =>
  one === undefined || two === undefined || one === two
    ? v
    : { ...v, ties: [...untied(v, one, two).ties, { between: [one, two], kind }] };

/** Pairs aboard who cannot stand each other. */
export const feuds = (v: Bound): readonly (readonly [number, number])[] =>
  v.ties
    .filter((t) => t.kind === 'grudge' && t.between.every((id) => v.crew.some((s) => s.id === id)))
    .map((t) => t.between);

const KNOWN_BEFORE = 0.35;
/** Some of those on the quay at the start already know each other, for better or worse. */
export const oldTies = (seed: number, port: PortId = 'palos'): readonly Tie[] => {
  const people = onTheQuay(seed, port, []);
  return people.slice(1).flatMap((s, i): readonly Tie[] => {
    const roll = (n: number) => hash(seed, s.id, SALT.oldTie, n);
    return roll(0) < KNOWN_BEFORE
      ? [
          {
            between: [pick(people.slice(0, i + 1), roll(1)).id, s.id],
            kind: roll(2) < 0.6 ? 'friends' : 'grudge',
          },
        ]
      : [];
  });
};

const CHANCE = 0.08;
const MOST = 2;
/** Shut up together for weeks, people take to each other, or the opposite. */
export const mingle = (v: Voyage): Voyage => {
  const roll = (n: number) => hash(v.seed, v.day, SALT.mingle, n);
  if (v.ashore || v.ended || v.crew.length < 4 || roll(0) > CHANCE) return v;
  const one = pick(v.crew, roll(1));
  const two = pick(
    v.crew.filter((s) => s !== one),
    roll(2),
  );
  const names = `${one.name} and ${two.name}`;
  const now = tieOf(v, one.id, two.id);
  if (now === 'grudge' && roll(3) < 0.35)
    return withLog(untied(v, one.id, two.id), `${names} have settled their quarrel`);
  const many = (s: Sailor) => friendsOf(v, s.id).length + foesOf(v, s.id).length >= MOST;
  if (now || many(one) || many(two)) return v;
  const warmth =
    0.65 +
    (one.want === two.want ? 0.15 : 0) -
    (v.ration === 'full' ? 0 : 0.25) -
    (one.temper === 'proud' || two.temper === 'proud' ? 0.2 : 0) -
    (v.unrest === 'quiet' ? 0 : 0.1);
  return roll(3) < clamp(warmth, 0.1, 0.9)
    ? withLog(tied(v, one.id, two.id, 'friends'), `${names} have become friends`)
    : withLog(tied(v, one.id, two.id, 'grudge'), `${names} have fallen out`);
};
