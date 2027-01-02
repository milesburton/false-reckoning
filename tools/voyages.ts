/** Sails many voyages with each kind of captain and reports how they went. Usage: node tools/voyages.ts [n] [port] */

import { isPort } from '../src/content/ports.ts';
import { chartsFrom, EMPTY, NO_CHARTS, remember } from '../src/sim/atlas.ts';
import { CAREFUL, CARELESS, captainWith, type Habits } from '../src/sim/captain.ts';
import { doubt } from '../src/sim/reckoning.ts';
import { milesBetween, offset } from '../src/sim/sphere.ts';
import type { Voyage } from '../src/sim/types.ts';
import { advanceDay, commandShip, createVoyage } from '../src/sim/voyage.ts';

import { monthOf } from '../src/sim/winds.ts';
import './weather.ts';

const n = Number(process.argv[2] ?? 200);
const port = isPort(process.argv[3]) ? process.argv[3] : 'palos';
const KINDS: Readonly<Record<string, Habits>> = {
  careful: CAREFUL,
  careless: CARELESS,
  'straight home': { ...CAREFUL, home: undefined },
  'tells the truth': { ...CAREFUL, tale: 'true' },
  'halves the count': { ...CAREFUL, tale: 'half' },
  'answers by chance': { ...CAREFUL, listens: 'by chance' },
  'never listens': { ...CAREFUL, listens: false },
  'few stores': { ...CAREFUL, days: 60, turnBack: 30 },
};
const mean = (xs: readonly number[]) => Math.round(xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length));
for (const [name, habits] of Object.entries(KINDS)) {
  let [inside, asked] = [0, 0];
  const ends: Voyage[] = [];
  for (let seed = 1; seed <= n; seed++) {
    let v = createVoyage(seed, true, NO_CHARTS, port);
    while (!v.ended && v.day < 600) {
      v = advanceDay(commandShip(v, captainWith(habits)));
      if (!v.ashore) {
        const [north, east] = offset(v.truth, v.reckoning.at);
        const d = doubt(v.reckoning);
        asked++;
        if (Math.hypot(north / d.north, east / d.east) <= 2) inside++;
      }
    }
    ends.push(v);
  }
  const how = Object.entries(Object.groupBy(ends, (v) => v.ended?.how ?? 'STUCK')).map(
    ([k, vs]) => `${k} ${Math.round(((vs?.length ?? 0) / n) * 100)}%`,
  );
  const home = ends.filter((v) => v.ended?.how === 'home');
  const found = ends.filter((v) => v.found);
  console.log(
    `${name}: ${how.join(', ')} | found ${Math.round((found.length / n) * 100)}% on day ${mean(found.map((v) => v.found?.day ?? 0))} | home on day ${mean(home.map((v) => v.day))} with ${mean(home.map((v) => v.crew.length))} aboard | in the smudge ${Math.round((inside / asked) * 100)}%`,
  );
  const cards = ends.reduce<Record<string, number>>((all, v) => {
    for (const id of v.seen) all[id] = (all[id] ?? 0) + 1 / n;
    return all;
  }, {});
  const told = (words: RegExp) =>
    Math.round((ends.filter((v) => v.log.some((e) => words.test(e.text))).length / n) * 100);
  const early = ends.filter((v) => v.ended?.how === 'overthrown' && !v.found).length;
  console.log(
    `  overthrown before land ${Math.round((early / n) * 100)}%, muttering ${told(/^Muttering/)}%, demand ${told(/^(Promised to turn|Talked them|Talked, and|Paid them|Agreed to turn|Nobody would|.* is in irons)/)}%, turned home ${told(/turned? for home|turns for home/)}% | cards a voyage ${Object.values(
      cards,
    )
      .reduce((a, b) => a + b, 0)
      .toFixed(1)}: ${Object.entries(cards)
      .map(([id, c]) => `${id} ${c.toFixed(1)}`)
      .join(', ')}`,
  );
  const when = Object.entries(Object.groupBy(ends, (v) => v.ship)).concat(
    Object.entries(Object.groupBy(ends, (v) => `month ${Math.floor(monthOf(v.leaves)) + 1}`)) as never,
  );
  console.log(
    `  home by start: ${when.map(([k, vs = []]) => `${k} ${Math.round((vs.filter((v) => v.ended?.how === 'home').length / vs.length) * 100)}%`).join(', ')}`,
  );
  console.log(
    '  stuck:',
    ends
      .filter((v) => !v.ended)
      .map((v) => v.seed)
      .slice(0, 8)
      .join(' '),
    '| deaths',
    JSON.stringify(
      ends.reduce<Record<string, number>>((t, v) => {
        for (const [k, c] of Object.entries(v.deaths)) t[k] = (t[k] ?? 0) + c;
        return t;
      }, {}),
    ),
  );
}

/** Does an atlas help? The same captains, each sailing several voyages with what the last ones brought home. */
const RUN = 6;
const runs = Array.from({ length: Math.ceil(n / 4) }, (_, run) => {
  let atlas = EMPTY;
  return Array.from({ length: RUN }, (_, i) => {
    let v = createVoyage(100_000 + run * RUN + i, true, chartsFrom(atlas), port);
    while (!v.ended && v.day < 600) v = advanceDay(commandShip(v));
    atlas = remember(atlas, v);
    const off = atlas.coast.map((c) => milesBetween(c.square, c.at));
    return { home: v.ended?.how === 'home', off: off.length > 0 ? mean(off) : undefined, land: off.length };
  });
});
for (let i = 0; i < RUN; i++) {
  const at = runs.map((run) => run[i] as (typeof runs)[number][number]);
  console.log(
    `voyage ${i + 1} of a run: home ${Math.round((at.filter((r) => r.home).length / at.length) * 100)}% | charts wrong by ${mean(at.flatMap((r) => (r.off === undefined ? [] : [r.off])))} miles, ${mean(at.map((r) => r.land))} squares`,
  );
}
