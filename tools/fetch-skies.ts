/** Makes src/assets/skies from photographed skies. Usage: node tools/fetch-skies.ts [folder of .hdr files]. About 320 MB. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { BRIGHTEST, SKIES, SKY_BEND, SKY_HIGH, SKY_WIDE } from '../src/view/skies.ts';

const AGENT = { headers: { 'User-Agent': 'asset-fetch' } };
const folder = process.argv[2];
const bytesOf = async (photo: string): Promise<Uint8Array> => {
  const file = folder && join(folder, `${photo}.hdr`);
  if (file && existsSync(file)) return readFileSync(file);
  const answer = await fetch(`https://api.polyhaven.com/files/${photo}`, AGENT);
  const { hdri } = (await answer.json()) as { hdri: { '8k': { hdr: { url: string } } } };
  return new Uint8Array(await (await fetch(hdri['8k'].hdr.url, AGENT)).arrayBuffer());
};
/** The upper half of a Radiance picture, in red, green and blue. */
const read = (bytes: Uint8Array): { wide: number; high: number; light: Float32Array } => {
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 2000));
  const size = /-Y (\d+) \+X (\d+)\n/.exec(head);
  if (!size) throw new Error('Not a Radiance picture');
  const [high, wide] = [Number(size[1]) / 2, Number(size[2])];
  const light = new Float32Array(high * wide * 3);
  const row = new Uint8Array(wide * 4);
  let i = size.index + size[0].length;
  for (let y = 0; y < high; y++) {
    i += 4;
    for (let c = 0; c < 4; c++)
      for (let x = 0; x < wide; ) {
        const n = bytes[i++] as number;
        if (n > 128) row.fill(bytes[i++] as number, c * wide + x, c * wide + x + n - 128);
        else {
          row.set(bytes.subarray(i, i + n), c * wide + x);
          i += n;
        }
        x += n > 128 ? n - 128 : n;
      }
    for (let x = 0; x < wide; x++) {
      const scale = 2 ** ((row[3 * wide + x] as number) - 136);
      for (let c = 0; c < 3; c++) light[(y * wide + x) * 3 + c] = (row[c * wide + x] as number) * scale;
    }
  }
  return { wide, high, light };
};
const lights: Record<string, unknown> = {};
for (const [name, { photo, bright }] of Object.entries(SKIES)) {
  const { wide, high, light } = read(await bytesOf(photo));
  const at = (x: number, y: number, c: number) =>
    light[(Math.min(high - 1, y) * wide + (((x % wide) + wide) % wide)) * 3 + c] as number;
  /** What a level surface gets from each row, as a share of an even sky. */
  const falls = (y: number) => {
    const up = (1 - (y + 0.5) / high) * (Math.PI / 2);
    return (2 * Math.sin(up) * Math.cos(up) * (Math.PI / 2 / high)) / wide;
  };
  let scale = 1;
  let [sky, sun, top, spot] = [[0, 0, 0], [0, 0, 0], 0, [0, 0]];
  // Once to find how bright it is, and again to part the sun from the sky.
  for (let pass = 0; pass < 2; pass++) {
    [sky, sun] = [
      [0, 0, 0],
      [0, 0, 0],
    ];
    for (let y = 0; y < high; y++)
      for (let x = 0; x < wide; x++) {
        const sum = at(x, y, 0) + at(x, y, 1) + at(x, y, 2);
        if (sum > top) [top, spot] = [sum, [x, y]];
        const over = pass === 1 && Math.max(at(x, y, 0), at(x, y, 1), at(x, y, 2)) * scale > BRIGHTEST;
        for (let c = 0; c < 3; c++) {
          const v = at(x, y, c) * scale;
          const kept = over ? Math.min(v, BRIGHTEST) : pass === 0 ? Math.min(v, 50) : v;
          (sky[c] as number) += kept * falls(y);
          (sun[c] as number) += (v - kept) * falls(y);
        }
      }
    if (pass === 0) scale = bright / (((sky[0] as number) + (sky[1] as number) + (sky[2] as number)) / 3);
  }
  const up = (1 - ((spot[1] as number) + 0.5) / high) * 90;
  const out = Buffer.alloc(SKY_WIDE * SKY_HIGH * 3);
  const step = wide / SKY_WIDE;
  for (let row = 0; row < SKY_HIGH; row++) {
    const y = (1 - ((SKY_HIGH - row - 0.5) / SKY_HIGH) ** (1 / SKY_BEND)) * high - 0.5;
    const [y0, v] = [Math.max(0, Math.floor(y)), Math.max(0, y) % 1];
    for (let col = 0; col < SKY_WIDE; col++)
      for (let c = 0; c < 3; c++) {
        const x = Math.floor(col * step);
        const grey = (at(x, y0, 0) + at(x, y0, 1) + at(x, y0, 2)) / 3;
        // Deep blue comes out violet on a screen, so colours are held back a little.
        const light_ = (at(x, y0, c) * (1 - v) + at(x, y0 + 1, c) * v) * scale * 0.84 + grey * scale * 0.16;
        out[(row * SKY_WIDE + col) * 3 + c] = Math.round(Math.sqrt(Math.min(1, light_ / BRIGHTEST)) * 255);
      }
  }
  const { size } = await sharp(out, { raw: { width: SKY_WIDE, height: SKY_HIGH, channels: 3 } })
    .webp({ quality: 93, effort: 6 })
    .toFile(`src/assets/skies/${name}.webp`);
  const tidy = (xs: readonly number[]) => xs.map((n) => Number(n.toFixed(3)));
  lights[name] = {
    round: Number((((spot[0] as number) / wide) * 360).toFixed(1)),
    up: Number(up.toFixed(1)),
    sky: tidy(sky),
  };
  console.log(name, Math.round(size / 1024), 'KB', JSON.stringify(lights[name]));
}
writeFileSync('src/content/skies.json', `${JSON.stringify(lights, null, 2)}\n`);
