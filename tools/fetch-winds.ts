/** Downloads ten years of monthly ocean winds from NOAA, averages them by month onto a coarse grid, and writes them for the game. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const SOURCE = 'https://coastwatch.noaa.gov/erddap/griddap/noaacwBlendedWindsMonthly.csv0';
const YEARS = Array.from({ length: 10 }, (_, i) => 1995 + i);
/** Three degrees between points: twelve of the source's quarter degrees. */
const STEP = 3;
const [WEST, SOUTH, WIDE, HIGH] = [-100, -40, 41, 36];
const VARIABLES = ['u_wind', 'v_wind', 'windspeed'] as const;
/** The server asks for ten seconds between requests. */
const PAUSE = 10_000;

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
/** Pieces already downloaded are kept, so that a dropped connection does not mean starting again. */
const KEPT = 'node_modules/.cache/winds';
mkdirSync(KEPT, { recursive: true });

const download = async (name: string, url: string): Promise<string> => {
  const file = `${KEPT}/${name}.csv`;
  if (existsSync(file)) return readFileSync(file, 'utf8');
  for (let tries = 1; ; tries++) {
    await wait(PAUSE * tries);
    try {
      const reply = await fetch(url);
      if (!reply.ok) throw new Error(`the server said ${reply.status}`);
      const text = await reply.text();
      writeFileSync(file, text);
      return text;
    } catch (error) {
      console.log(name, String(error));
      if (tries === 5) throw error;
    }
  }
};

type Sum = { count: number; total: number[] };
const sums: Sum[] = Array.from({ length: 12 * HIGH * WIDE }, () => ({ count: 0, total: [0, 0, 0] }));
const at = (month: number, row: number, col: number) => (month * HIGH + row) * WIDE + col;
const range = (from: string | number, step: number, to: string | number) =>
  encodeURIComponent(`[(${from}):${step}:(${to})]`);

for (const year of YEARS) {
  // The source counts longitude from 0 to 360, so the Atlantic is in two pieces.
  for (const [from, to] of [
    [260, 359],
    [2, 20],
  ] as const) {
    const box = `${range(`${year}-01-15`, 1, `${year}-12-20`)}${encodeURIComponent('[(10.0)]')}${range(SOUTH, STEP * 4, SOUTH + STEP * (HIGH - 1))}${range(from, STEP * 4, to)}`;
    const text = await download(
      `${year}-${from}`,
      `${SOURCE}?${VARIABLES.map((name) => name + box).join(',')}`,
    );
    for (const line of text.trim().split('\n')) {
      const [time = '', , lat, lon, ...values] = line.split(',');
      const numbers = values.map(Number);
      if (!numbers.every(Number.isFinite)) continue;
      const col = Math.round(((Number(lon) > 180 ? Number(lon) - 360 : Number(lon)) - WEST) / STEP);
      const sum = sums[at(Number(time.slice(5, 7)) - 1, Math.round((Number(lat) - SOUTH) / STEP), col)];
      if (!sum) throw new Error(`Unexpected line: ${line}`);
      sum.count++;
      numbers.forEach((n, i) => {
        sum.total[i] = (sum.total[i] as number) + n;
      });
    }
    console.log(year, from);
  }
}

/** Points on land have no wind, so they borrow their neighbours' to keep coasts smooth. */
let grid = sums.map(({ count, total }) => (count > 0 ? total.map((n) => n / count) : undefined));
const missing = grid.filter((cell) => !cell).length;
while (grid.some((cell) => !cell)) {
  grid = grid.map((cell, i) => {
    if (cell) return cell;
    const [month, row, col] = [Math.floor(i / (HIGH * WIDE)), Math.floor(i / WIDE) % HIGH, i % WIDE];
    const near = [
      [row - 1, col],
      [row + 1, col],
      [row, col - 1],
      [row, col + 1],
    ]
      .flatMap(([r = 0, c = 0]) => (r >= 0 && r < HIGH && c >= 0 && c < WIDE ? [grid[at(month, r, c)]] : []))
      .filter((n) => n !== undefined);
    return near.length > 0
      ? [0, 1, 2].map((k) => near.reduce((sum, n) => sum + (n[k] as number), 0) / near.length)
      : undefined;
  });
}
const tenths = grid.flatMap((cell) => (cell as number[]).map((n) => Math.round(n * 10)));
writeFileSync(
  'src/content/winds.json',
  `${JSON.stringify({ west: WEST, south: SOUTH, step: STEP, wide: WIDE, high: HIGH, winds: tenths })}\n`,
);
console.log(`${grid.length} points, ${missing} filled in from their neighbours`);
