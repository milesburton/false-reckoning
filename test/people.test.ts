import { describe, expect, it } from 'vitest';
import { CAREFUL, captainWith } from '../src/sim/captain.ts';
import { answer, CARD_IDS, CARDS, type CardId, readCard } from '../src/sim/cards.ts';
import { attempt } from '../src/sim/commands.ts';
import { known } from '../src/sim/known.ts';
import { averageTrust, feel, isAgainst, shareAgainst, stir, worriesOf } from '../src/sim/mood.ts';
import { brew } from '../src/sim/mutiny.ts';
import type { Command, Sailor, Voyage } from '../src/sim/types.ts';
import { advanceDay, commandShip, createVoyage, playDay } from '../src/sim/voyage.ts';
import { cardText, moodText, panel } from '../src/ui/panels.ts';

const must = (voyage: Voyage, command: Command): Voyage => {
  const outcome = attempt(voyage, command);
  if ('problem' in outcome) throw new Error(outcome.problem);
  return outcome.voyage;
};
/** A real voyage at sea on a given day, with nothing waiting to be answered. */
const atSea = (seed = 3, day = 22): Voyage => {
  let voyage = createVoyage(seed, true);
  while (voyage.day < day) voyage = playDay(voyage);
  const { card: _, ...rest } = voyage;
  return { ...rest, auto: false, promises: [], unrest: 'quiet', unrestSince: 0 };
};
const everyone = (voyage: Voyage, change: Partial<Sailor>): Voyage => ({
  ...voyage,
  crew: voyage.crew.map((s) => ({ ...s, ...change })),
});
const fearAfter = (voyage: Voyage) => feel(voyage).crew.reduce((sum, s) => sum + s.fear, 0);
const trustAfter = (voyage: Voyage) => averageTrust(feel(voyage));

describe('hiring', () => {
  it('offers one of each trade at Palos, and never the same person twice', () => {
    const start = createVoyage(8);
    const { quay } = known(start);
    expect(new Set(quay.map((s) => s.skill)).size).toBe(6);
    const first = quay[0] as Sailor;
    const next = must(start, { type: 'hire', id: first.id });
    expect(next.crew).toHaveLength(1);
    expect(next.money).toBeLessThan(start.money);
    expect(known(next).quay).not.toContainEqual(first);
    const gone = must(next, { type: 'dismiss', id: first.id });
    expect(known(gone).quay.map((s) => s.id)).not.toContain(first.id);
  });
  it('needs a crew to sail', () => {
    expect(attempt(createVoyage(1), { type: 'setSail', course: 225 })).toEqual({
      problem: 'She needs at least 5 people',
    });
  });
});

describe('moods', () => {
  const sea = atSea();
  it('worsen with distance told, hunger and the dead', () => {
    expect(fearAfter({ ...sea, told: sea.told + 1500 })).toBeGreaterThan(fearAfter(sea));
    expect(fearAfter({ ...sea, deaths: { fever: 3 } })).toBeGreaterThan(fearAfter(sea));
    expect(trustAfter({ ...sea, ration: 'half' })).toBeLessThan(trustAfter(sea));
    expect(fearAfter({ ...sea, stores: [] })).toBeGreaterThan(fearAfter(sea));
  });
  it('ease once land is found', () => {
    expect(fearAfter({ ...sea, found: { at: [26, -75], day: 30 } })).toBeLessThan(fearAfter(sea));
  });
  it('depend on temper', () => {
    const [timid, bold] = (['fearful', 'bold'] as const).map(
      (temper) => stir(everyone(sea, { temper, fear: 10 }), 0, 20).crew[0]?.fear,
    );
    expect(timid).toBeGreaterThan(bold as number);
  });
  it('are explained to the player', () => {
    const sailor = sea.crew[0] as Sailor;
    expect(worriesOf({ ...sea, told: 2500 }, sailor).map((w) => w.why)).toContain('how far we have come');
    expect(moodText({ trust: 20, fear: 80 })[0]).toBe('against you');
    expect(panel(known({ ...sea, told: 2500 }), () => true)).toContain('on their mind');
  });
});

describe('the automatic captain', () => {
  it('settles on a course even with land on every side', () => {
    const bearings = Array.from({ length: 16 }, (_, i) => i * 22.5);
    for (const course of [0, 67.5, 90, 200])
      for (const homebound of [true, false]) {
        const hemmed: Voyage = { ...atSea(), course, homebound, sight: { shore: 'old', bearings } };
        expect(commandShip(hemmed).log.filter((e) => e.day === hemmed.day).length).toBeLessThan(8);
      }
  });
});

describe('the false count', () => {
  const lied: Voyage = {
    ...atSea(),
    logged: 2000,
    told: 1000,
    tale: 'half',
    card: { id: 'count', who: atSea().crew[0]?.id as number },
  };
  it('costs more when denied and exposed than when admitted', () => {
    const admitted = answer(lied, 0) as Voyage;
    // Nobody trusts this captain, so the denial fails.
    const hated = everyone(lied, { trust: 30 });
    const exposed = Array.from({ length: 40 }, (_, day) => answer({ ...hated, day }, 1) as Voyage).find(
      (v) => v.told === 2000,
    ) as Voyage;
    const owned = answer(hated, 0) as Voyage;
    expect(admitted.told).toBe(2000);
    expect(averageTrust(exposed)).toBeLessThan(averageTrust(owned));
  });
  it('is only ever found out when the count is false', () => {
    for (let seed = 1; seed <= 60; seed++) {
      let voyage = createVoyage(seed, true);
      while (!voyage.ended)
        voyage = advanceDay(commandShip(voyage, captainWith({ ...CAREFUL, tale: 'true' })));
      expect(voyage.seen).not.toContain('count');
    }
  });
});

describe('mutiny', () => {
  const angry = everyone({ ...atSea(), unrestSince: 0 }, { trust: 10, fear: 90 });
  it('always mutters, then demands, before anyone draws a knife', () => {
    const first = brew(angry);
    expect([first.unrest, first.card]).toEqual(['muttering', undefined]);
    expect(brew(first).card).toBeUndefined();
    const second = brew({ ...first, day: first.day + 4 });
    expect([second.unrest, second.card?.id]).toEqual(['demand', 'demand']);
    const { card: _, ...waiting } = second;
    expect(brew({ ...waiting, day: second.day + 4 }).card?.id).toBe('attempt');
  });
  it('never comes unannounced in a whole voyage', () => {
    for (let seed = 1; seed <= 80; seed++) {
      let voyage = createVoyage(seed, true);
      const steps: string[] = [];
      while (!voyage.ended) {
        voyage = playDay(voyage);
        if (voyage.unrest !== steps.at(-1)) steps.push(voyage.unrest);
        if (voyage.card?.id === 'attempt')
          expect(steps).toEqual(expect.arrayContaining(['muttering', 'demand']));
      }
    }
  });
  it('holds you to a promise', () => {
    const card = { ...angry, card: { id: 'demand' as const, who: angry.crew[0]?.id as number } };
    const promised = answer(card, 0) as Voyage;
    expect(promised.promises).toEqual([{ kind: 'turn', by: angry.day + 4 }]);
    const due = brew({ ...promised, day: angry.day + 4 });
    expect(due.card?.id).toBe('deadline');
    const [kept, broken] = [answer(due, 0) as Voyage, answer(due, 1) as Voyage];
    expect(kept.homebound).toBe(true);
    expect(averageTrust(broken)).toBeLessThan(averageTrust(kept));
    expect(attempt(kept, { type: 'steer', course: 270 })).toEqual({
      problem: 'They will not steer west again',
    });
  });
  it('is won by whoever has more friends', () => {
    const facing = (voyage: Voyage) =>
      Array.from(
        { length: 60 },
        (_, day) =>
          answer(
            { ...voyage, day: day + 20, card: { id: 'attempt', who: voyage.crew[0]?.id as number } },
            0,
          ) as Voyage,
      ).filter((v) => !v.ended).length;
    const loved = { ...angry, crew: angry.crew.map((s, i) => (i < 3 ? s : { ...s, trust: 80, fear: 10 })) };
    expect(shareAgainst(loved)).toBeLessThan(0.5);
    expect(facing(loved)).toBeGreaterThan(50);
    expect(facing(angry)).toBeLessThan(15);
  });
});

describe('cards', () => {
  const sea = atSea();
  const [who, other] = [sea.crew[0]?.id as number, sea.crew[1]?.id as number];
  const holding = (id: CardId): Voyage => ({ ...sea, money: 200, card: { id, who, other } });
  it('stop the day until they are answered', () => {
    const waiting = holding('weed');
    expect(advanceDay(waiting)).toBe(waiting);
    expect(attempt(waiting, { type: 'steer', course: 90 })).toEqual({
      problem: 'The crew are waiting for an answer',
    });
    expect(attempt(sea, { type: 'choose', option: 0 })).toEqual({ problem: 'There is nothing to answer' });
    expect(attempt(waiting, { type: 'choose', option: 9 })).toHaveProperty('problem');
  });
  it('can all be read and answered in every way, and always say what happened', () => {
    for (const id of CARD_IDS) {
      const held = holding(id);
      expect(cardText(known(held))).toContain(CARDS[id].title.split('’')[0]);
      const read = readCard(known(held));
      expect(read?.answers.length).toBeGreaterThan(1);
      expect(read?.answers.some((a) => a.can)).toBe(true);
      read?.answers.forEach(({ can }, option) => {
        const after = answer(held, option);
        if (!can) return;
        expect(typeof after).toBe('object');
        const next = after as Voyage;
        expect(next.card).toBeUndefined();
        expect(next.log.length).toBeGreaterThan(held.log.length);
        expect(
          next.crew.every(
            (s) => s.trust >= 0 && s.trust <= 100 && s.fear >= 0 && s.fear <= 100 && s.health > 0,
          ),
        ).toBe(true);
      });
    }
  });
  it('make the choices count', () => {
    const home = (listens: boolean | 'by chance') =>
      Array.from({ length: 150 }, (_, i) => {
        let voyage = createVoyage(i + 1, true);
        while (!voyage.ended) voyage = advanceDay(commandShip(voyage, captainWith({ ...CAREFUL, listens })));
        return voyage;
      }).filter((v) => v.ended?.how === 'home').length;
    expect(home(true)).toBeGreaterThan(home('by chance') * 1.5);
  });
  it('count who is against you the same way everywhere', () => {
    expect(isAgainst({ trust: 40, fear: 41 })).toBe(true);
  });
});
