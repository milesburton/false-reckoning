/** Downloads NASA's Blue Marble picture of the Earth and shrinks it for the end of the voyage. */
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';

const PICTURE =
  'https://assets.science.nasa.gov/content/dam/science/esd/eo/images/bmng/bmng-topography-bathymetry/august/world.topo.bathy.200408.3x5400x2700.jpg';
const SHA256 = 'f76d7b94445e8975a755c849ddaa93ed07b7e01118fb0b7e6bc5546a68c18d5c';

const bytes = Buffer.from(await (await fetch(PICTURE)).arrayBuffer());
const found = createHash('sha256').update(bytes).digest('hex');
if (found !== SHA256) throw new Error(`The picture has changed: expected ${SHA256}, got ${found}`);
// Phones can all hold a texture this wide, and smaller copies need powers of two.
const small = await sharp(bytes).resize(4096, 2048).webp({ quality: 72 }).toBuffer();
mkdirSync('src/assets', { recursive: true });
writeFileSync('src/assets/earth.webp', small);
console.log(`${Math.round(small.length / 1024)} kB`);
