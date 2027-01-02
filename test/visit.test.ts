import { describe, expect, it } from 'vitest';
import { AT_HOME, chosen, type Moment, STAY, visited } from '../src/view/visit.ts';

const SEA: Moment = { land: false, storm: false, aboard: false, day: 3 };
const atSea = visited(AT_HOME, SEA, 1);

describe('going aboard by itself', () => {
  it('does not count the port she leaves from', () => {
    expect(visited(AT_HOME, { ...SEA, land: true }, 1).why).toBeUndefined();
  });
  it('happens at a landfall and in a storm', () => {
    expect(visited(atSea, { ...SEA, land: true }, 1).why).toBe('land');
    expect(visited(atSea, { ...SEA, storm: true }, 1).why).toBe('storm');
  });
  it('leaves out storms that would go by in a flash', () => {
    expect(visited(atSea, { ...SEA, storm: true, day: 0.2 }, 1).why).toBeUndefined();
  });
  it('ends when the storm is over, but not at once', () => {
    const aboard = visited(atSea, { ...SEA, storm: true }, 1);
    const soon = visited(aboard, { ...SEA, aboard: true }, 1);
    expect(soon.why).toBe('storm');
    expect(visited(soon, { ...SEA, aboard: true }, STAY).why).toBeUndefined();
  });
  it('is not done again once somebody has gone back to the chart', () => {
    const aboard = visited(atSea, { ...SEA, land: true }, 1);
    const back = visited(aboard, { ...SEA, land: true }, 1);
    expect(back).toMatchObject({ refused: true });
    expect(visited(visited(back, SEA, 1), { ...SEA, land: true }, 1).why).toBeUndefined();
  });
  it('leaves alone somebody who chose the ship', () => {
    const aboard = chosen(visited(atSea, { ...SEA, land: true }, 1));
    expect(visited(aboard, { ...SEA, aboard: true }, STAY * 2).why).toBeUndefined();
  });
});
