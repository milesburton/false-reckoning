/** Builds the coasts seen from the ship: NOAA's heights every 460 m, coloured from NASA's picture.
 *  Downloads about 1 GB. Usage: node tools/fetch-relief.ts [folder to keep the downloads in] */
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import sharp from 'sharp';
import { ACROSS, PIECE, pieceName, stepped, TINTS, toByte } from '../src/relief-format.ts';

const NASA =
  'https://assets.science.nasa.gov/content/dam/science/esd/eo/images/bmng/bmng-topography-bathymetry/august/world.topo.bathy.200408.3x21600x10800.jpg';
const NOAA =
  'https://www.ngdc.noaa.gov/mgg/global/relief/ETOPO2022/data/15s/15s_surface_elev_gtif/ETOPO_2022_v1_15s_';
const TO = 'src/assets/relief';

const given = process.argv[2];
const folder = given ?? mkdtempSync(join(tmpdir(), 'false-reckoning-relief-'));
const download = async (url: string): Promise<string> => {
  const file = join(folder, url.split('/').at(-1) as string);
  if (existsSync(file)) return file;
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`${url}: ${answer.status}`);
  writeFileSync(file, Buffer.from(await answer.arrayBuffer()));
  return file;
};

/** NOAA cuts the Earth into squares of 15 degrees, named after their north-west corner. */
const SHEET = 15;
const SHEETS = { tops: [75, 60, 45, 30, 15, 0], wests: [-105, -90, -75, -60, -45, -30, -15] };
/** Samples from the sea, about 20 miles, past which land is only a far-off hill. */
const INLAND = 80;

const picture = sharp(await download(NASA), { limitInputPixels: false });
const pad = (n: number, to: number) => String(Math.abs(n)).padStart(to, '0');

/** Colours of the land alone, spread over the water beside it so that no beach is blue. */
const tintsOf = async (south: number, west: number, isLand: (x: number, y: number) => boolean) => {
  const wide = PIECE * 60;
  const raw = await picture
    .clone()
    .extract({
      left: Math.round((west + 180) * 60),
      top: Math.round((90 - south - PIECE) * 60),
      width: wide,
      height: wide,
    })
    .raw()
    .toBuffer();
  const block = wide / TINTS;
  let cells = Array.from({ length: TINTS * TINTS }, (_, cell) => {
    const [x0, y0] = [(cell % TINTS) * block, Math.floor(cell / TINTS) * block];
    const sum = [0, 0, 0, 0];
    for (let y = y0; y < y0 + block; y++)
      for (let x = x0; x < x0 + block; x++) {
        const [r, g, b] = [0, 1, 2].map((c) => raw[(y * wide + x) * 3 + c] as number) as [
          number,
          number,
          number,
        ];
        // Bluer than it is red or green means the pixel is mostly water.
        if (!isLand((x + 0.5) / wide, (y + 0.5) / wide) || b > Math.max(r, g) + 4) continue;
        for (const [i, v] of [r, g, b, 1].entries()) sum[i] = (sum[i] as number) + v;
      }
    const n = sum[3] as number;
    return n > 0 ? sum.slice(0, 3).map((v) => v / n) : undefined;
  });
  const known = cells.filter((c) => c !== undefined);
  const usual = known.length
    ? [0, 1, 2].map((i) => known.reduce((sum, c) => sum + (c[i] as number), 0) / known.length)
    : [70, 80, 50];
  for (let round = 0; round < 8; round++)
    cells = cells.map((cell, i) => {
      if (cell) return cell;
      const x = i % TINTS;
      const beside = [x > 0 ? i - 1 : -1, x < TINTS - 1 ? i + 1 : -1, i - TINTS, i + TINTS]
        .map((j) => cells[j])
        .filter((c) => c !== undefined);
      return beside.length
        ? [0, 1, 2].map((k) => beside.reduce((sum, c) => sum + (c[k] as number), 0) / beside.length)
        : undefined;
    });
  return [0, 1, 2].map((k) => Uint8Array.from(cells, (c) => Math.round((c ?? usual)[k] as number)));
};

rmSync(TO, { recursive: true, force: true });
mkdirSync(TO, { recursive: true });
let [pieces, total] = [0, 0];
for (const top of SHEETS.tops)
  for (const left of SHEETS.wests) {
    const name = `${top < 0 ? 'S' : 'N'}${pad(top, 2)}W${pad(left, 3)}_surface.tif`;
    const { data, info } = await sharp(await download(NOAA + name), { limitInputPixels: false })
      .raw({ depth: 'float' })
      .toBuffer({ resolveWithObject: true });
    const metres = new Float32Array(data.buffer, data.byteOffset, data.length / 4);
    for (let down = 0; down < SHEET; down += PIECE)
      for (let across = 0; across < SHEET; across += PIECE) {
        const [x0, y0] = [across * 240, down * 240];
        const high = (x: number, y: number) =>
          metres[((y0 + y) * info.width + x0 + x) * info.channels] as number;
        const bytes = new Uint8Array(ACROSS * ACROSS);
        // Counts of sea samples above and to the left, to ask quickly whether any sea is near.
        const seas = new Uint32Array((ACROSS + 1) ** 2);
        for (let y = 0; y < ACROSS; y++)
          for (let x = 0, run = 0; x < ACROSS; x++) {
            const i = y * ACROSS + x;
            bytes[i] = toByte(high(x, y));
            run += (bytes[i] as number) <= 24 ? 1 : 0;
            seas[(y + 1) * (ACROSS + 1) + x + 1] = (seas[y * (ACROSS + 1) + x + 1] as number) + run;
          }
        const wet = seas.at(-1) as number;
        if (wet === ACROSS * ACROSS) continue;
        const near = (x: number, y: number): boolean => {
          const [l, r] = [Math.max(0, x - INLAND), Math.min(ACROSS, x + INLAND)];
          const [t, b] = [Math.max(0, y - INLAND), Math.min(ACROSS, y + INLAND)];
          const at = (cx: number, cy: number) => seas[cy * (ACROSS + 1) + cx] as number;
          return at(r, b) - at(l, b) - at(r, t) + at(l, t) > 0;
        };
        // Far inland, one height for every 8 by 8 samples is plenty.
        for (let y = 0; y < ACROSS; y += 8)
          for (let x = 0; x < ACROSS; x += 8) {
            if (near(x + 4, y + 4)) continue;
            let sum = 0;
            for (let i = 0; i < 64; i++) sum += high(x + (i % 8), y + (i >> 3));
            const flat = Math.max(25, toByte(sum / 64));
            for (let i = 0; i < 8; i++) bytes.fill(flat, (y + i) * ACROSS + x, (y + i) * ACROSS + x + 8);
          }
        const [south, west] = [top - down - PIECE, left + across];
        const tints = await tintsOf(
          south,
          west,
          (u, v) => (bytes[Math.floor(v * ACROSS) * ACROSS + Math.floor(u * ACROSS)] as number) > 24,
        );
        const packed = gzipSync(Buffer.concat([bytes, ...tints].map(stepped)), { level: 9 });
        writeFileSync(`${TO}/${pieceName(south, west)}.bin`, packed);
        pieces++;
        total += packed.length;
      }
    console.log(name, `${pieces} pieces, ${Math.round(total / 1024)} kB`);
  }
if (!given) rmSync(folder, { recursive: true, force: true });
