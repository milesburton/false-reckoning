/** Makes src/assets/ground.webp: photographs of ground, wood and canvas, one above another. See the credits page of the docs. */
import sharp from 'sharp';
import { GROUNDS, SIDE } from '../src/view/ground.ts';

const AGENT = { headers: { 'User-Agent': 'asset-fetch' } };
const photos = await Promise.all(
  GROUNDS.map(async (name) => {
    const answer = await fetch(`https://api.polyhaven.com/files/${name}`, AGENT);
    const files = (await answer.json()) as { Diffuse: { '1k': { jpg: { url: string } } } };
    const photo = await fetch(files.Diffuse['1k'].jpg.url, AGENT);
    if (!photo.ok) throw new Error(`${name} would not download`);
    return sharp(Buffer.from(await photo.arrayBuffer()))
      .resize(SIDE, SIDE)
      .toBuffer();
  }),
);
const { size } = await sharp({
  create: { width: SIDE, height: SIDE * photos.length, channels: 3, background: '#000' },
})
  .composite(photos.map((input, i) => ({ input, left: 0, top: i * SIDE })))
  .webp({ quality: 78 })
  .toFile('src/assets/ground.webp');
console.log(`ground.webp: ${Math.round(size / 1024)} KB`);
