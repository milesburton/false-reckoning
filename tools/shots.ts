/** Takes pictures of the running game for a person to look at. Usage: node tools/shots.ts <url> <folder> [name] */
import { chromium, type Page } from '@playwright/test';
import { seedFor } from './seeds.ts';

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
  await press(page, 'Hire and buy as advised');
};
/** Watches until something needs an answer, then takes over. */
const untilCard = async (page: Page) => {
  await watch(page, 18);
  await press(page, 'Automatic');
  for (let i = 0; i < 40; i++) {
    if (await page.locator('body[data-card]:not([data-card=""])').count()) return;
    await page
      .getByRole('button', { name: 'Sail on', exact: true })
      .click({ timeout: 500 })
      .catch(() => {});
    await page.waitForTimeout(150);
  }
};
const atSea = async (page: Page) => {
  await watch(page, 24);
  await press(page, 'Automatic');
};
/** Sails a voyage home, then fits out the next with its chart aboard. */
const second = async (page: Page) => {
  await press(page, 'Watch an automatic captain');
  await page.waitForSelector('body[data-ended="home"]', { timeout: 90_000 });
  await press(page, 'Sail again');
  await press(page, 'Pause');
  await press(page, 'Automatic');
  await press(page, 'New voyage');
  await press(page, 'Start again');
};
/** Turns the globe by hand: pixels right and down, then steps closer. */
const swing = (right: number, down: number, closer: number) => async (page: Page) => {
  await atSea(page);
  for (let i = 0; i < Math.abs(closer); i++) await press(page, closer > 0 ? 'Closer' : 'Further away');
  if (right === 0 && down === 0) return;
  const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
  const [x, y] = width < 760 ? [width / 2, height * 0.33] : [width * 0.65, height * 0.45];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + right, y + down, { steps: 6 });
  await page.mouse.up();
};
/** Sails to the end, then waits for the telling to get so far. */
const told = (how: string, seconds: number, then?: (page: Page) => Promise<void>) => async (page: Page) => {
  await press(page, 'Watch an automatic captain');
  await page.waitForSelector(`body[data-ended="${how}"]`, { timeout: 90_000 });
  await press(page, 'Automatic');
  await page.waitForTimeout(seconds * 1000);
  await then?.(page);
};
const aboard = async (page: Page) => {
  await press(page, 'Watch an automatic captain');
  await page.waitForSelector('body[data-found="yes"]', { timeout: 60_000 });
  await press(page, 'Pause');
  await press(page, 'See from the ship');
  await page.waitForSelector('body[data-sea="land"]', { timeout: 30_000 });
  await page.waitForTimeout(4000);
};
type Shot = readonly [string, number, number, string, (page: Page) => Promise<void>];
const FAST = '?seed=7&pace=20';
const HOME = `?seed=${seedFor('home')}&pace=20`;
const LOST = `?seed=${seedFor('overthrown')}&pace=20`;
const SHOTS: readonly Shot[] = [
  ['start', 1280, 800, '?seed=7', async () => {}],
  ['port', 1280, 800, '?seed=7', byHand],
  ['sea', 1280, 800, FAST, atSea],
  [
    'shore',
    1280,
    800,
    HOME,
    async (page) => {
      await press(page, 'Watch an automatic captain');
      await page.waitForSelector('body[data-found="yes"]', { timeout: 60_000 });
      await press(page, 'Automatic');
    },
  ],
  ['aboard', 1280, 800, HOME, aboard],
  ['phone-aboard', 390, 844, HOME, aboard],
  ['end-early', 1280, 800, HOME, told('home', 4)],
  ['end', 1280, 800, HOME, told('home', 11)],
  ['end-chart', 1280, 800, HOME, told('home', 10, (page) => press(page, 'Old chart'))],
  ['end-lost', 1280, 800, LOST, told('overthrown', 11)],
  ['phone-end', 390, 844, HOME, told('home', 11)],
  ['second', 1280, 800, HOME, second],
  ['phone-second', 390, 844, HOME, second],
  ['africa', 1280, 800, FAST, swing(-330, -60, -1)],
  ['back', 1280, 800, FAST, swing(420, 0, -1)],
  ['near', 1280, 800, FAST, swing(0, 0, 4)],
  ['phone-near', 390, 844, FAST, swing(40, 0, 3)],
  ['card', 1280, 800, FAST, untilCard],
  ['phone-card', 390, 844, FAST, untilCard],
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
