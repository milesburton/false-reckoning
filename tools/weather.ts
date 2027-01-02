/** Puts every year of weather on the shelf, for tools and tests that run without a browser. Import it for its effect. */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { shelve } from '../src/sim/weather.ts';
import { YEARS } from '../src/weather-format.ts';

for (const year of YEARS)
  shelve(year, gunzipSync(readFileSync(new URL(`../src/assets/weather/${year}.bin`, import.meta.url))));
