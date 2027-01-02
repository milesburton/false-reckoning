import type { PortId } from '../src/content/ports.ts';
import { NO_CHARTS } from '../src/sim/atlas.ts';
import type { Ending } from '../src/sim/types.ts';
import { createVoyage, playDay } from '../src/sim/voyage.ts';
import './weather.ts';

/** The first seed whose automatic voyage ends a certain way, so that changing the balance does not break tests and pictures. */
export const seedFor = (how: Ending, port: PortId = 'palos'): number => {
  for (let seed = 1; seed < 500; seed++) {
    let voyage = createVoyage(seed, true, NO_CHARTS, port);
    while (!voyage.ended) voyage = playDay(voyage);
    if (voyage.ended.how === how) return seed;
  }
  throw new Error(`No voyage ends ${how}`);
};
