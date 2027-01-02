/**
 * Downloads recorded weather for the Atlantic (ERA5, from the copy Google keeps for WeatherBench 2) and packs it for the game.
 * Usage: node tools/fetch-weather.ts [year ...]
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { Blosc } from 'numcodecs';
import { DAYS, GRID, LENGTH, packed, SPOTS, YEARS } from '../src/weather-format.ts';

const SOURCE =
  'https://storage.googleapis.com/weatherbench2/datasets/era5/1959-2023_01_10-6h-240x121_equiangular_with_poles_conservative.zarr';
const VARIABLES = [
  '10m_u_component_of_wind',
  '10m_v_component_of_wind',
  'total_cloud_cover',
  'total_precipitation_6hr',
] as const;
const [LONGITUDES, LATITUDES, CHUNK] = [240, 121, 8];
const FIRST = Date.UTC(1959, 0, 1);
const CONNECTIONS = 24;

const folder = 'src/assets/weather';
/** Finished pieces are kept, so that a dropped connection does not mean starting again. */
const kept = 'node_modules/.cache/weather';
mkdirSync(folder, { recursive: true });
mkdirSync(kept, { recursive: true });

const blosc = Blosc.fromConfig({ id: 'blosc' });
const download = async (path: string): Promise<Uint8Array> => {
  for (let tries = 1; ; tries++)
    try {
      const reply = await fetch(`${SOURCE}/${path}`);
      if (!reply.ok) throw new Error(`the server said ${reply.status}`);
      return await blosc.decode(new Uint8Array(await reply.arrayBuffer()));
    } catch (error) {
      if (tries === 5) throw new Error(`${path}: ${error}`);
      await new Promise((done) => setTimeout(done, 1000 * tries));
    }
};
const doubles = (bytes: Uint8Array) => new Float64Array(bytes.slice().buffer);
const latitudes = doubles(await download('latitude/0'));
const longitudes = doubles(await download('longitude/0'));
const mask = new Float32Array((await download('land_sea_mask/0.0')).slice().buffer);

/** Where each of the game's points lies in the source, whichever way round that is stored. */
const places = Array.from({ length: SPOTS }, (_, i) => {
  const lat = GRID.south + Math.floor(i / GRID.wide) * GRID.step;
  const lon = (GRID.west + (i % GRID.wide) * GRID.step + 360) % 360;
  const near = (wanted: number) => (n: number) => Math.abs(n - wanted) < 1e-6;
  const [row, col] = [latitudes.findIndex(near(lat)), longitudes.findIndex(near(lon))];
  if (row < 0 || col < 0) throw new Error(`The source has no point at ${lat}, ${lon}`);
  return col * LATITUDES + row;
});
const isLand = places.map((place) => (mask[place] as number) > 0.5);
/** Wind drops over land, so near a coast each land point takes its value from the sea beside it. */
const seaBeside = places.map((_, i) => {
  if (!isLand[i]) return [i];
  const [row, col] = [Math.floor(i / GRID.wide), i % GRID.wide];
  return [-1, 0, 1].flatMap((up) =>
    [-1, 0, 1].flatMap((over) => {
      const [r, c] = [row + up, col + over];
      const j = r * GRID.wide + c;
      return r >= 0 && r < GRID.high && c >= 0 && c < GRID.wide && !isLand[j] ? [j] : [];
    }),
  );
});

/** The game's points only, for two days at a time. */
const piece = async (variable: string, chunk: number): Promise<Float32Array> => {
  const file = `${kept}/${variable}-${chunk}.bin`;
  if (existsSync(file)) return new Float32Array(new Uint8Array(readFileSync(file)).buffer);
  const all = new Float32Array((await download(`${variable}/${chunk}.0.0`)).slice().buffer);
  const wanted = new Float32Array(CHUNK * SPOTS);
  for (let time = 0; time < CHUNK; time++)
    for (const [i, place] of places.entries())
      wanted[time * SPOTS + i] = all[time * LONGITUDES * LATITUDES + place] as number;
  writeFileSync(file, new Uint8Array(wanted.buffer));
  return wanted;
};

const fetchYear = async (year: number): Promise<void> => {
  const start = ((Date.UTC(year, 2, 1) - FIRST) / 86_400_000) * 4;
  const chunks = [Math.floor(start / CHUNK), Math.floor((start + DAYS * 4 - 1) / CHUNK)] as const;
  const jobs = VARIABLES.flatMap((variable) =>
    Array.from({ length: chunks[1] - chunks[0] + 1 }, (_, i) => [variable, chunks[0] + i] as const),
  );
  const pieces = new Map<string, Float32Array>();
  const queue = jobs.values();
  await Promise.all(
    Array.from({ length: CONNECTIONS }, async () => {
      for (const [variable, chunk] of queue) pieces.set(variable + chunk, await piece(variable, chunk));
    }),
  );
  const read = (variable: (typeof VARIABLES)[number], day: number, i: number): number[] =>
    [0, 1, 2, 3].map((part) => {
      const time = start + day * 4 + part;
      const found = pieces.get(variable + Math.floor(time / CHUNK))?.[(time % CHUNK) * SPOTS + i];
      if (found === undefined || !Number.isFinite(found))
        throw new Error(`${variable} is missing on day ${day}`);
      return found;
    });
  const mean = (values: readonly number[]) => values.reduce((a, b) => a + b, 0) / values.length;
  const out = new Uint8Array(LENGTH);
  for (let day = 0; day < DAYS; day++) {
    const sea = places.map((_, i) => {
      if (isLand[i]) return [];
      const [east, north] = [read(VARIABLES[0], day, i), read(VARIABLES[1], day, i)];
      const [e, n] = [mean(east), mean(north)];
      const height = Math.max(...east.map((speed, part) => Math.hypot(speed, north[part] as number)));
      return [
        e,
        n,
        Math.max(0, height - Math.hypot(e, n)),
        mean(read(VARIABLES[2], day, i)),
        read(VARIABLES[3], day, i).reduce((a, b) => a + b, 0) * 1000,
      ];
    });
    for (const [i, beside] of seaBeside.entries()) {
      const value = (kind: number) =>
        beside.length > 0 ? mean(beside.map((j) => sea[j]?.[kind] as number)) : 0;
      const pack = [packed.wind, packed.wind, packed.gust, packed.cloud, packed.rain];
      for (const [kind, write] of pack.entries()) out[(kind * DAYS + day) * SPOTS + i] = write(value(kind));
    }
  }
  const small = gzipSync(out, { level: 9 });
  writeFileSync(`${folder}/${year}.bin`, small);
  console.log(year, `${Math.round(small.length / 1024)} KB`);
};

const wanted = process.argv.slice(2).map(Number);
for (const year of wanted.length > 0 ? wanted : YEARS) await fetchYear(year);
