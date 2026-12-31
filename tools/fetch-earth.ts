/** Builds the Earth shown at the end of a voyage: NASA's picture, NOAA's heights and Natural Earth's coasts.
 *  Downloads about 500 MB. Usage: node tools/fetch-earth.ts [folder to keep the downloads in] */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import sharp from 'sharp';
import { readShapes, unzipped } from './shapes.ts';

const NASA =
  'https://assets.science.nasa.gov/content/dam/science/esd/eo/images/bmng/bmng-topography-bathymetry/august/world.topo.bathy.200408.3x21600x10800.jpg';
const NOAA =
  'https://www.ngdc.noaa.gov/mgg/global/relief/ETOPO2022/data/60s/60s_surface_elev_gtif/ETOPO_2022_v1_60s_N90W180_surface.tif';
const COASTS = 'https://naciscdn.org/naturalearth/10m/physical/ne_10m_land.zip';
const SUMS: Readonly<Record<string, string>> = {
  [NASA]: '05d984f723776f3d44fc473cc3d9eb67a48c425e82a56d7133e3761b2e231e86',
  [NOAA]: '9d27d4b8ea8e76977e2988bca667d7c8fa68b927355feffcddd6b4875a7fd08e',
  [COASTS]: 'e547d749445eaa0964aba76738090ec88f5e63c4585122170f98c67a7ea922dc',
};

const given = process.argv[2];
const folder = given ?? mkdtempSync(join(tmpdir(), 'false-reckoning-earth-'));
const download = async (url: string): Promise<Buffer> => {
  const file = join(folder, url.split('/').at(-1) as string);
  if (!existsSync(file)) writeFileSync(file, Buffer.from(await (await fetch(url)).arrayBuffer()));
  const bytes = readFileSync(file);
  const found = createHash('sha256').update(bytes).digest('hex');
  if (found !== SUMS[url]) throw new Error(`${url} has changed: expected ${SUMS[url]}, got ${found}`);
  return bytes;
};
const save = (name: string, bytes: Uint8Array): void => {
  writeFileSync(`src/assets/${name}`, bytes);
  console.log(`${name}: ${Math.round(bytes.length / 1024)} kB`);
};

const WIDE = 4096;
const HIGH = WIDE / 2;
mkdirSync('src/assets', { recursive: true });

const picture = await download(NASA);
// Every phone can hold a texture 4096 wide. Smaller copies of a texture need powers of two.
save('earth.webp', await sharp(picture).resize(4096, 2048).webp({ quality: 72 }).toBuffer());
save('earth-sharp.webp', await sharp(picture).resize(8192, 4096).webp({ quality: 74 }).toBuffer());

const shapes = readShapes(unzipped(await download(COASTS), ['shp'])('shp'));
const coast = { wide: 8192, high: 4096 };
const d = shapes
  .flat()
  .map(
    (ring) =>
      `M${ring.map(([lon, lat]) => `${(((lon + 180) / 360) * coast.wide).toFixed(1)} ${(((90 - lat) / 180) * coast.high).toFixed(1)}`).join('L')}Z`,
  )
  .join('');
const drawn = Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${coast.wide}" height="${coast.high}"><rect width="100%" height="100%"/><path fill="#fff" fill-rule="evenodd" d="${d}"/></svg>`,
);
save('coast.webp', await sharp(drawn, { unlimited: true }).webp({ quality: 60, effort: 6 }).toBuffer());

await download(NOAA);
const { data, info } = await sharp(join(folder, NOAA.split('/').at(-1) as string), {
  limitInputPixels: false,
})
  .resize(WIDE, HIGH, { kernel: 'cubic', fit: 'fill' })
  .raw({ depth: 'float' })
  .toBuffer({ resolveWithObject: true });
const metres = new Float32Array(data.buffer, data.byteOffset, data.length / 4);
console.log(
  info,
  'from',
  metres.reduce((a, b) => Math.min(a, b)),
  'to',
  metres.reduce((a, b) => Math.max(a, b)),
);

// Kept in tens of metres, and the deep sea floor in eighties. Each is stored as the step up from its western neighbour,
// high bytes first and then low bytes, because long runs of like bytes pack small.
const tens = (at: number): number => {
  const high = metres[at * info.channels] as number;
  return high < -300 ? Math.round(high / 80) * 8 : Math.round(high / 10);
};
const packed = new Uint8Array(WIDE * HIGH * 2);
for (let i = 0; i < WIDE * HIGH; i++) {
  const step = tens(i) - (i % WIDE === 0 ? 0 : tens(i - 1)) + 32768;
  packed[i] = step >> 8;
  packed[WIDE * HIGH + i] = step & 255;
}
save('heights.bin', gzipSync(packed, { level: 9 }));
if (!given) rmSync(folder, { recursive: true, force: true });
