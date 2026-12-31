import { describe, expect, it } from 'vitest';
import { accountOf } from '../src/sim/account.ts';
import { attempt } from '../src/sim/commands.ts';
import { known } from '../src/sim/known.ts';
import type { Command, Voyage } from '../src/sim/types.ts';
import { createVoyage, playDay } from '../src/sim/voyage.ts';
import { createSaves } from '../src/storage.ts';
import { escaped } from '../src/ui/html.ts';
import { bar, ending, logList, panel, placeText } from '../src/ui/panels.ts';

const canIn = (voyage: Voyage) => (command: Command) => 'voyage' in attempt(voyage, command);
const sailed = (days: number) =>
  Array.from({ length: days }).reduce<Voyage>((v) => playDay(v), createVoyage(7, true));

describe('panels', () => {
  it('show a shop in town and a helm at sea', () => {
    const start = createVoyage(7);
    expect(panel(known(start), canIn(start))).toContain('Buy 5 water');
    const sea = sailed(25);
    const html = panel(known(sea), canIn(sea));
    expect(html).toContain('Turn left');
    expect(html).toMatch(/miles today|cannot sail into it/);
    expect(bar(known(sea), 'Name', { speed: 1, running: true, asking: false })).toContain('Pause');
    expect(logList(known(sea))).toContain('Day ');
  });
  it('say how unsure the pilot is', () => {
    expect(placeText(known(createVoyage(7)))).toBe('Palos');
    expect(placeText(known(sailed(30)))).toMatch(/give or take \d+ miles/);
  });
  it('tell the ending', () => {
    let voyage = createVoyage(5, true);
    while (!voyage.ended) voyage = playDay(voyage);
    const html = ending(known(voyage), { remarks: accountOf(voyage) ?? [], country: 'Bahamas', shores: [] });
    expect(html).toContain('what is now the Bahamas');
    expect(html).toContain('miles a day');
    expect(html).toContain('Sail again');
  });
  it('escape text', () => {
    expect(escaped('<b>"&\'')).toBe('&lt;b&gt;&quot;&amp;&#39;');
  });
});

describe('saves', () => {
  it('survive a browser that will not store anything', () => {
    const blocked = createSaves(() => {
      throw new Error('blocked');
    });
    expect(blocked.save(createVoyage(1))).toBe(false);
    expect(blocked.load()).toBeUndefined();
  });
});
