import { describe, expect, it } from 'vitest';
import { attempt } from '../src/sim/commands.ts';
import { known } from '../src/sim/known.ts';
import type { Command, Voyage } from '../src/sim/types.ts';
import { createVoyage, playDay } from '../src/sim/voyage.ts';
import { createSaves } from '../src/storage.ts';
import { escaped } from '../src/ui/html.ts';
import { bar, ending, logList, panel, placeText } from '../src/ui/panels.ts';
import { frameFor, placeAt, project } from '../src/view/projection.ts';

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
    let voyage = createVoyage(7, true);
    while (!voyage.ended) voyage = playDay(voyage);
    expect(ending(known(voyage), 300)).toContain('300 miles out');
  });
  it('escape text', () => {
    expect(escaped('<b>"&\'')).toBe('&lt;b&gt;&quot;&amp;&#39;');
  });
});

describe('chart', () => {
  const room = { width: 1200, height: 800, left: 380, top: 50, bottom: 0 };
  it('turns places into pixels and back', () => {
    const frame = frameFor(room, [[28, -17]]);
    const [x, y] = project(frame, [30, -30]);
    const [lat, lon] = placeAt(frame, x, y);
    expect(lat).toBeCloseTo(30);
    expect(lon).toBeCloseTo(-30);
    expect(x).toBeGreaterThan(380);
  });
  it('does not hint at how wide the ocean is', () => {
    const shown = (lon: number) => project(frameFor(room, [[28, lon]]), [28, -60])[0];
    expect(shown(-17)).toBeLessThan(380);
    expect(shown(-55)).toBeGreaterThan(380);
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
