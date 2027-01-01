import { describe, expect, it } from 'vitest';
import { answer, deal } from '../src/sim/cards.ts';
import { attempt } from '../src/sim/commands.ts';
import { known } from '../src/sim/known.ts';
import { feel, followers, touch } from '../src/sim/mood.ts';
import { deserialise, serialise } from '../src/sim/save.ts';
import { feuds, friendsOf, mingle, oldTies, tied, tieOf, untied } from '../src/sim/ties.ts';
import type { Sailor, Tie, Voyage } from '../src/sim/types.ts';
import { createVoyage, playDay } from '../src/sim/voyage.ts';
import { panel } from '../src/ui/panels.ts';

/** Ten days out, with nothing between anybody yet. */
const sea = ((): Voyage => {
  let voyage = createVoyage(3, true);
  while (voyage.day < 22) voyage = playDay(voyage);
  const { card: _, ...rest } = voyage;
  return { ...rest, auto: false, unrest: 'quiet', ties: [] };
})();
const [ana, ben, cal] = sea.crew.map((s) => s.id) as [number, number, number];
const of = (voyage: Voyage, id: number) => voyage.crew.find((s) => s.id === id) as Sailor;
const feeling = (voyage: Voyage, moods: Readonly<Record<number, Partial<Sailor>>>): Voyage => ({
  ...voyage,
  crew: voyage.crew.map((s) => ({ ...s, temper: 'steady', trust: 60, fear: 20, ...moods[s.id] })),
});

describe('ties between people', () => {
  it('are there before the voyage, and can be seen before hiring', () => {
    const starts = Array.from({ length: 40 }, (_, seed) => createVoyage(seed + 1));
    const kinds = starts.flatMap((v) => v.ties.map((t) => t.kind));
    expect(kinds).toContain('friends');
    expect(kinds).toContain('grudge');
    const one = starts.find((v) => v.ties.length > 2) as Voyage;
    expect(one.ties).toEqual(oldTies(one.seed));
    expect(panel(known(one), () => true)).toMatch(/Friend of|At odds with/);
    const hired = attempt(one, { type: 'hire', id: one.ties[0]?.between[0] as number });
    if ('problem' in hired) throw new Error(hired.problem);
    expect(panel(known(hired.voyage), () => true)).toMatch(/\(aboard\)[\s\S]*\(on the quay\)/);
  });
  it('are only ever one thing at a time', () => {
    const friends = tied(sea, ana, ben, 'friends');
    expect(tieOf(friends, ben, ana)).toBe('friends');
    const foes = tied(friends, ben, ana, 'grudge');
    expect(foes.ties).toHaveLength(1);
    expect(feuds(foes)).toHaveLength(1);
    expect(untied(foes, ana, ben).ties).toEqual([]);
    expect(tied(sea, ana, ana, 'friends')).toBe(sea);
  });
  it('form at sea, more bitterly on short rations, and never in harbour', () => {
    const made = (voyage: Voyage) =>
      Array.from({ length: 3000 }, (_, day) => mingle({ ...voyage, day }).ties[0]).filter(
        (t): t is Tie => t !== undefined,
      );
    const bitter = (ties: readonly Tie[]) => ties.filter((t) => t.kind === 'grudge').length / ties.length;
    expect(made(sea).length).toBeGreaterThan(100);
    expect(bitter(made({ ...sea, ration: 'half' }))).toBeGreaterThan(bitter(made(sea)) + 0.1);
    expect(made({ ...sea, ashore: 'gomera' })).toEqual([]);
  });
  it('carry a kindness or a slight to friends, and a little the other way to enemies', () => {
    const bound = feeling(tied(tied(sea, ana, ben, 'friends'), ana, cal, 'grudge'), {});
    const punished = touch(bound, ana, -20, 0);
    expect(of(punished, ana).trust).toBeLessThan(of(punished, ben).trust);
    expect(of(punished, ben).trust).toBeLessThan(60);
    expect(of(punished, cal).trust).toBeGreaterThan(60);
  });
  it('make friends feel alike', () => {
    const moods = { [ana]: { trust: 90, fear: 5 }, [ben]: { trust: 20, fear: 70 } };
    const apart = feel(feeling(sea, moods));
    const close = feel(feeling(tied(sea, ana, ben, 'friends'), moods));
    expect(of(close, ben).trust).toBeGreaterThan(of(apart, ben).trust);
    expect(of(close, ana).trust).toBeLessThan(of(apart, ana).trust);
  });
  it('decide who stands behind a mutiny', () => {
    const angry = { [ana]: { trust: 10, fear: 90 }, [cal]: { trust: 10, fear: 90 } };
    const wavering = { ...angry, [ben]: { trust: 50, fear: 40 } };
    expect(followers(feeling(sea, wavering), ana)).toBe(2);
    expect(followers(feeling(tied(sea, ana, ben, 'friends'), wavering), ana)).toBe(3);
    expect(followers(feeling(tied(sea, ana, cal, 'grudge'), wavering), ana)).toBe(1);
  });
  it('are changed by how you judge a quarrel', () => {
    const card = { id: 'quarrel' as const, who: ana, other: ben };
    const friends = tied(sea, ana, ben, 'friends');
    expect(tieOf(answer({ ...friends, card }, 0) as Voyage, ana, ben)).toBe('grudge');
    const shaken = Array.from(
      { length: 60 },
      (_, day) => answer({ ...tied(sea, ana, ben, 'grudge'), day, card }, 3) as Voyage,
    ).map((v) => tieOf(v, ana, ben));
    expect(new Set(shaken)).toEqual(new Set([undefined, 'grudge']));
  });
  it('bring their own cards, about the right people', () => {
    const dealt = (voyage: Voyage) =>
      Array.from({ length: 1500 }, (_, i) => deal({ ...voyage, seen: [], lastCard: 0, day: 22 + i }).card);
    const foes = dealt(tied(sea, ana, ben, 'grudge')).filter((c) => c?.id === 'bad-blood');
    expect(foes.length).toBeGreaterThan(10);
    expect(foes.every((c) => c?.who === ana && c.other === ben)).toBe(true);
    const stirring = feeling(
      { ...tied(sea, ana, ben, 'friends'), unrest: 'muttering' },
      { [ana]: { trust: 10, fear: 90 } },
    );
    const friends = dealt(stirring).filter((c) => c?.id === 'peacemaker');
    expect(friends.length).toBeGreaterThan(10);
    expect(friends.every((c) => c?.who === ben && c.other === ana)).toBe(true);
    expect(dealt(sea).some((c) => c?.id === 'bad-blood' || c?.id === 'peacemaker')).toBe(false);
  });
  it('matter when somebody is paid off', () => {
    const ashore = feeling({ ...tied(sea, ana, ben, 'friends'), ashore: 'gomera' }, {});
    const left = attempt(ashore, { type: 'dismiss', id: ana });
    if ('problem' in left) throw new Error(left.problem);
    expect(of(left.voyage, ben).trust).toBeLessThan(60);
    expect(friendsOf(left.voyage, ben)).toEqual([]);
  });
  it('are saved, and a voyage saved before them still opens', () => {
    const bound = tied(sea, ana, ben, 'grudge');
    expect(deserialise(serialise(bound))).toEqual(bound);
    const { ties: _, ...old } = bound;
    expect(deserialise(serialise(old as Voyage))?.ties).toEqual([]);
    expect(
      deserialise(serialise({ ...bound, ties: [{ between: [1], kind: 'x' }] } as never)),
    ).toBeUndefined();
  });
});
