/** Takes pictures of the running game for a person to look at. Usage: node tools/shots.ts <url> <folder> [name] */
import { chromium, type Page } from '@playwright/test';

const [url = 'http://localhost:4640', folder = 'test-results', only] = process.argv.slice(2);
const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();
const watch = async (page: Page, untilDay: number) => {
  await press(page, 'Watch an automatic captain');
  await page.waitForFunction((day) => Number(document.body.dataset.day) >= day, untilDay, {
    timeout: 60_000,
  });
  await press(page, 'Pause');
};
const byHand = async (page: Page) => {
  await press(page, 'I will be captain');
  await press(page, 'Buy what the pilot advises');
};
const atSea = async (page: Page) => {
  await watch(page, 24);
  await press(page, 'Automatic');
};
type Shot = readonly [string, number, number, string, (page: Page) => Promise<void>];
const FAST = '?seed=7&pace=20';
const SHOTS: readonly Shot[] = [
  ['start', 1280, 800, '?seed=7', async () => {}],
  ['port', 1280, 800, '?seed=7', byHand],
  ['sea', 1280, 800, FAST, atSea],
  [
    'shore',
    1280,
    800,
    FAST,
    async (page) => {
      await press(page, 'Watch an automatic captain');
      await page.waitForSelector('body[data-found="yes"]', { timeout: 60_000 });
      await press(page, 'Automatic');
    },
  ],
  [
    'end',
    1280,
    800,
    FAST,
    async (page) => {
      await press(page, 'Watch an automatic captain');
      await page.waitForSelector('body[data-ended="home"]', { timeout: 90_000 });
    },
  ],
  ['phone-start', 390, 844, '?seed=7', async () => {}],
  ['phone-port', 390, 844, '?seed=7', byHand],
  ['phone-sea', 390, 844, FAST, atSea],
];

const browser = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=gl-egl', '--ignore-gpu-blocklist'],
});
for (const [name, width, height, query, act] of SHOTS) {
  if (only && only !== name) continue;
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('console', (m) => m.type() === 'error' && console.error(name, m.text()));
  page.on('pageerror', (e) => console.error(name, e.message));
  try {
    await page.goto(url + query);
    await page.waitForSelector('body[data-ready]');
    await act(page);
    await page.waitForTimeout(1500);
  } catch (error) {
    console.error(name, String(error).split('\n').slice(0, 4).join(' '));
  }
  await page.screenshot({ path: `${folder}/${name}.png` });
  console.log(name);
  await page.close();
}
await browser.close();
