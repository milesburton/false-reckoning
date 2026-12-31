import { expect, type Page, test } from '@playwright/test';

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
  const errors = await open(page, '/?seed=8&pace=40');
  await press(page, 'Watch an automatic captain');
  await page.waitForSelector('body[data-found="yes"]', { timeout: 60_000 });
  await page.waitForSelector('body[data-ended="home"]', { timeout: 90_000 });
  await expect(page.locator('#card')).toContainText('where you really went');
  await expect(page.locator('#card')).toContainText('Your chart is kept');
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
  await page.mouse.click(420, 760);
  await expect(page.locator('#panel')).toContainText(/Course: (SW|SSW|WSW)/);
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
