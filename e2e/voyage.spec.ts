import { expect, type Page, test } from '@playwright/test';
import { seedFor } from '../tools/seeds.ts';

const HOME = seedFor('home');
const NORTHERN = seedFor('home', 'bristol');

const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();
const day = (page: Page) => page.evaluate(() => Number(document.body.dataset.day));
const open = async (page: Page, query: string) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(query);
  await page.waitForSelector('body[data-ready]');
  return errors;
};

test('an automatic captain finds land and gets home', async ({ page }) => {
  const errors = await open(page, `/?seed=${HOME}&pace=40`);
  await press(page, 'Watch an automatic captain');
  await page.waitForSelector('body[data-found="yes"]', { timeout: 60_000 });
  await page.waitForSelector('body[data-ended="home"]', { timeout: 90_000 });
  await expect(page.locator('#panel')).toContainText('Where you really went');
  await expect(page.locator('#panel')).toContainText('Your chart is kept');
  await page.getByText('More, and where this comes from').first().click();
  await expect(page.locator('.followed details[open] a').first()).toHaveAttribute('href', /^https:/);
  await press(page, 'Sail again');
  await press(page, 'Pause');
  await press(page, 'New voyage');
  await press(page, 'Start again');
  await expect(page.locator('#panel')).toContainText('Your chart shows the land they found');
  expect(errors).toEqual([]);
});

test('a voyage by hand: buy, sail, steer, and carry on after a reload', async ({ page }) => {
  const errors = await open(page, '/?pace=4');
  await press(page, 'I will be captain');
  await press(page, 'Hire and buy as advised');
  await expect(page.locator('#panel')).toContainText(/1\d people/);
  await page.getByText('Who they are').click();
  await press(page, '×3');
  await press(page, '×1');
  await expect(page.locator('#panel details', { hasText: 'Who they are' })).not.toHaveAttribute('open');
  await press(page, 'SW');
  await expect.poll(() => day(page), { timeout: 30_000 }).toBeGreaterThan(0);
  if (await page.getByRole('button', { name: 'Pause' }).isVisible()) await press(page, 'Pause');
  await press(page, 'Turn right');
  await expect(page.locator('#panel')).toContainText('Course: WSW');
  await page.keyboard.press('ArrowRight');
  await page.mouse.click(700, 700);
  await expect(page.locator('#panel')).toContainText(/Course: (SW|SSW|WSW|S)\b/);
  const before = await day(page);
  await page.reload();
  await page.waitForSelector('body[data-ready]');
  expect(await day(page)).toBe(before);
  await expect(page.locator('#panel')).toContainText('Course:');
  await press(page, 'Sail on');
  await expect.poll(() => day(page), { timeout: 30_000 }).toBeGreaterThan(before);
  expect(errors).toEqual([]);
});

test('the crew ask, and the voyage waits for an answer', async ({ page }) => {
  const errors = await open(page, '/?seed=7&pace=20');
  await press(page, 'Watch an automatic captain');
  await expect.poll(() => day(page), { timeout: 30_000 }).toBeGreaterThan(16);
  await press(page, 'Automatic');
  const waiting = page.locator('.answers button:enabled');
  await expect(async () => {
    const on = page.getByRole('button', { name: 'Sail on', exact: true });
    if ((await waiting.count()) === 0 && (await on.count()) > 0) await on.click({ timeout: 500 });
    await expect(waiting.first()).toBeVisible({ timeout: 500 });
  }).toPass({ timeout: 40_000 });
  const before = await day(page);
  await page.waitForTimeout(800);
  expect(await day(page)).toBe(before);
  await waiting.last().click();
  await press(page, 'Carry on');
  await expect(page.locator('#card')).toBeHidden();
  expect(errors).toEqual([]);
});

test('automatic can be switched on and off at sea', async ({ page }) => {
  await open(page, '/?seed=5&pace=20');
  await press(page, 'Watch an automatic captain');
  await expect.poll(() => day(page), { timeout: 30_000 }).toBeGreaterThan(3);
  await press(page, 'Automatic');
  await expect(page.getByRole('button', { name: 'Automatic' })).toHaveAttribute('aria-pressed', 'false');
  await press(page, 'Automatic');
  const now = await day(page);
  await expect.poll(() => day(page), { timeout: 30_000 }).toBeGreaterThan(now + 3);
});

const looking = (page: Page) => page.evaluate(() => document.body.dataset.looking);
const steering = (page: Page) => page.locator('.compass').getAttribute('aria-label');

test('the globe turns and zooms without steering the ship', async ({ page }) => {
  const errors = await open(page, '/?seed=5&pace=20');
  await press(page, 'Watch an automatic captain');
  await expect.poll(() => day(page), { timeout: 30_000 }).toBeGreaterThan(3);
  await press(page, 'Pause');
  await press(page, 'Automatic');
  await page.waitForTimeout(1500);
  const [before, course] = [await looking(page), await steering(page)];
  await page.mouse.move(800, 300);
  await page.mouse.down();
  await page.mouse.move(950, 380, { steps: 5 });
  await page.mouse.up();
  expect(await looking(page)).not.toBe(before);
  expect(await steering(page)).toBe(course);
  await page.keyboard.press('Shift+ArrowLeft');
  await page.mouse.wheel(0, -400);
  await press(page, 'Closer');
  expect(await steering(page)).toBe(course);
  await press(page, 'Follow the ship');
  await expect.poll(() => looking(page)).toBe(before);
  await expect(page.getByRole('button', { name: 'Follow the ship' })).toBeHidden();
  expect(errors).toEqual([]);
});

test('two fingers zoom on a phone, and a tap steers', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const page = await context.newPage();
  const errors = await open(page, 'http://localhost:4640/?seed=5&pace=20');
  await press(page, 'Watch an automatic captain');
  await expect.poll(() => day(page), { timeout: 30_000 }).toBeGreaterThan(3);
  await press(page, 'Pause');
  await press(page, 'Automatic');
  const course = await steering(page);
  const fingers = await context.newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', apart: number) =>
    fingers.send('Input.dispatchTouchEvent', {
      type,
      touchPoints:
        type === 'touchEnd'
          ? []
          : [
              { x: 180 - apart, y: 260, id: 0 },
              { x: 180 + apart, y: 260, id: 1 },
            ],
    });
  await touch('touchStart', 30);
  for (const apart of [40, 55, 70, 90]) await touch('touchMove', apart);
  await touch('touchEnd', 0);
  await expect(page.getByRole('button', { name: 'Follow the ship' })).toBeVisible();
  expect(await steering(page)).toBe(course);
  await press(page, 'Follow the ship');
  await page.waitForTimeout(1200);
  await page.touchscreen.tap(60, 250);
  await expect.poll(() => steering(page)).not.toBe(course);
  expect(errors).toEqual([]);
  await context.close();
});

const shown = (page: Page) => page.evaluate(() => document.body.dataset.shown);

test('the end is told on the satellite picture, and the old chart comes back on request', async ({
  page,
}) => {
  const errors = await open(page, `/?seed=${HOME}&pace=40`);
  await press(page, 'Watch an automatic captain');
  await page.waitForSelector('body[data-ended="home"]', { timeout: 90_000 });
  await press(page, 'Automatic');
  await expect.poll(() => shown(page), { timeout: 30_000 }).toBe('1.0 1.0');
  await expect(page.locator('#credit')).toContainText('Picture: NASA Earth Observatory. Heights: NOAA');
  await expect(page.locator('#panel')).toContainText('what is now');
  await press(page, 'Old chart');
  await expect.poll(() => shown(page)).toBe('0.0 1.0');
  await expect(page.locator('#credit')).toBeHidden();
  await press(page, 'Watch the voyage again');
  await expect.poll(() => shown(page)).not.toBe('0.0 1.0');
  expect(errors).toEqual([]);
});

test('the end is still told when the picture cannot be fetched', async ({ page }) => {
  await page.route('**/earth*.webp', (route) => route.abort());
  const errors = await open(page, `/?seed=${HOME}&pace=40`);
  await press(page, 'Watch an automatic captain');
  await page.waitForSelector('body[data-ended="home"]', { timeout: 90_000 });
  await press(page, 'Automatic');
  await expect.poll(() => shown(page), { timeout: 30_000 }).toBe('0.0 1.0');
  await expect(page.getByRole('button', { name: 'Satellite' })).toHaveCount(0);
  await expect(page.locator('#panel')).toContainText('What went well');
  expect(errors).toEqual([]);
});

test('the view from the ship: look round, steer by it, and go back to the chart', async ({ page }) => {
  const errors = await open(page, '/?seed=7&pace=4');
  await press(page, 'I will be captain');
  await press(page, 'Hire and buy as advised');
  await press(page, 'See from the ship');
  await page.waitForSelector('body[data-sea="land"]', { timeout: 30_000 });
  const facing = () => page.evaluate(() => Number(document.body.dataset.facing));
  const before = await facing();
  const sea = await page.locator('#sea').boundingBox();
  if (!sea) throw new Error('No sea');
  const [x, y] = [sea.x + sea.width * 0.3, sea.y + sea.height * 0.5];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 200, y, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => Math.abs((await facing()) - before), { timeout: 20_000 }).toBeGreaterThan(10);
  await page.mouse.click(x, y);
  await expect(page.locator('#panel')).toContainText('Course:');
  await press(page, 'Hold still');
  await press(page, 'Set the sea moving');
  await expect(page.getByRole('button', { name: 'Hold still' })).toBeVisible();
  await press(page, 'The chart');
  await expect(page.locator('#sea')).toBeHidden();
  await expect(page.getByRole('button', { name: 'See from the ship' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('the weather is credited, and its year is told only at the end', async ({ page }) => {
  await open(page, `/?seed=${HOME}&pace=40`);
  await expect(page.locator('#card')).toContainText('Copernicus Climate Change Service');
  await press(page, 'Watch an automatic captain');
  await expect.poll(() => day(page), { timeout: 30_000 }).toBeGreaterThan(3);
  await expect(page.locator('body')).not.toContainText('were real');
  await page.waitForSelector('body[data-ended="home"]', { timeout: 90_000 });
  await expect(page.locator('#panel')).toContainText(/worked out for (19|20)\d\d/);
  await expect(page.locator('#panel')).toContainText(
    'Neither the European Commission nor ECMWF is responsible',
  );
});

test('a new voyage sails without the weather, and a saved one waits for it', async ({ page }) => {
  await open(page, '/?pace=20');
  await press(page, 'Watch an automatic captain');
  await expect.poll(() => day(page), { timeout: 30_000 }).toBeGreaterThan(2);
  await press(page, 'Pause');
  const before = await day(page);
  const weather = /\/\d{4}[^/]*\.bin/;
  await page.route(weather, (route) => route.abort());
  await page.reload();
  await expect(page.locator('#panel')).toContainText('Your voyage is safe');
  await page.unroute(weather);
  await press(page, 'Try again');
  await page.waitForSelector('body[data-ready]');
  expect(await day(page)).toBe(before);
  await page.route(weather, (route) => route.abort());
  await open(page, '/?seed=5&pace=20');
  await press(page, 'Watch an automatic captain');
  await expect.poll(() => day(page), { timeout: 30_000 }).toBeGreaterThan(2);
});

test('she is shown for a landfall, and not again once somebody goes back to the chart', async ({ page }) => {
  await page.goto('./?seed=1&pace=6');
  await page.locator('[data-does*="watch"]').first().click();
  await expect(page.locator('body')).toHaveClass(/aboard/, { timeout: 40_000 });
  await page.locator('#chart').click();
  await expect(page.locator('body')).not.toHaveClass(/aboard/);
  await page.waitForTimeout(3000);
  await expect(page.locator('body')).not.toHaveClass(/aboard/);
});

test('a voyage from Bristol, chosen on the first page', async ({ page }) => {
  const errors = await open(page, `/?seed=${NORTHERN}&pace=40`);
  await expect(page.locator('#bar')).toContainText('Palos');
  await press(page, 'Bristol, in England');
  await expect(page.locator('#bar')).toContainText('Bristol');
  await expect(page.locator('#card')).toContainText('fog, gales, ice');
  await press(page, 'Watch an automatic captain');
  await page.waitForSelector('body[data-ended="home"]', { timeout: 120_000 });
  await expect(page.locator('#panel')).toContainText('Your chart is kept');
  await press(page, 'New voyage');
  await press(page, 'Start from Palos');
  await expect(page.locator('#log')).toContainText(/Palos|Canar/);
  expect(errors).toEqual([]);
});
