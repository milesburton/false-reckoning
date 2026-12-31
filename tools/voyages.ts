/** Sails many voyages with each kind of captain and reports how they went. Usage: node tools/voyages.ts [n] */
import { CAREFUL, CARELESS, captainWith, type Habits } from '../src/sim/captain.ts';
import { doubt } from '../src/sim/reckoning.ts';
import { offset } from '../src/sim/sphere.ts';
import type { Voyage } from '../src/sim/types.ts';
import { advanceDay, commandShip, createVoyage } from '../src/sim/voyage.ts';

const n = Number(process.argv[2] ?? 200);
const KINDS: Readonly<Record<string, Habits>> = {
  careful: CAREFUL,
  careless: CARELESS,
  'straight home': { ...CAREFUL, home: undefined },
  'few stores': { ...CAREFUL, days: 60, turnBack: 30 },
};
const mean = (xs: readonly number[]) => Math.round(xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length));
for (const [name, habits] of Object.entries(KINDS)) {
  let [inside, asked] = [0, 0];
  const ends: Voyage[] = [];
  for (let seed = 1; seed <= n; seed++) {
    let v = createVoyage(seed, true);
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
    `${name}: ${how.join(', ')} | found ${Math.round((found.length / n) * 100)}% on day ${mean(found.map((v) => v.found?.day ?? 0))} | home on day ${mean(home.map((v) => v.day))} with ${mean(home.map((v) => v.crew.length))} of 12 | in the smudge ${Math.round((inside / asked) * 100)}%`,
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
