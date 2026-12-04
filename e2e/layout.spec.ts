import { devices, expect, test, type Browser, type Page } from '@playwright/test';

const { defaultBrowserType: _ignored, ...iPhone } = devices['iPhone 13'];
const LONG = 'Mago de Oz - Resacosix en Hispania (Lyric Video) | RAREZAS';

async function createParty(page: Page): Promise<string> {
  await page.goto('/');
  await page.getByRole('button', { name: 'Start a party' }).click();
  await page.waitForURL(/\/host\/[A-Z0-9]{6}$/);
  return page.url().split('/').pop()!;
}

async function guestWithQueue(host: Page, browser: Browser, baseURL: string, code: string, songs: number): Promise<Page> {
  const context = await browser.newContext({ ...iPhone, viewport: { width: 360, height: 640 }, baseURL });
  const page = await context.newPage();
  await page.goto(`/j/${code}`);
  await page.getByLabel('Your name').fill('Ana');
  await page.getByRole('button', { name: 'Join the jam' }).click();
  await page.getByLabel('Search songs').fill(LONG);
  await page.getByLabel('Search songs').press('Enter');
  await expect(page.getByTestId('result')).toHaveCount(5);
  for (let i = 0; i < songs; i++) {
    await page.getByTestId('result').nth(i % 5).getByRole('button', { name: 'Add', exact: true }).click();
    await expect(host.getByTestId('queue-item')).toHaveCount(i); // results cover the guest's own queue
  }
  await page.getByRole('button', { name: 'Close results' }).click();
  return page;
}

const width = async (page: Page, selector: string) => (await page.locator(selector).first().boundingBox())!.width;
const overflowX = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

test('on a small phone queued titles stay readable and nothing overflows sideways', async ({ page, browser, baseURL }) => {
  const code = await createParty(page);
  const guest = await guestWithQueue(page, browser, baseURL!, code, 4);
  expect(await width(guest, '[data-testid="queue-title"]')).toBeGreaterThanOrEqual(150); // one row: art, title, three buttons
  expect(await overflowX(guest)).toBeLessThanOrEqual(0);

  await page.setViewportSize({ width: 360, height: 640 });
  await page.getByRole('button', { name: 'Start party' }).click();
  await expect(page.getByTestId('queue-item').first()).toBeVisible();
  expect(await width(page, '[data-testid="queue-title"]')).toBeGreaterThanOrEqual(150); // one row: art, title, three buttons
  expect(await overflowX(page)).toBeLessThanOrEqual(0);
  expect(await width(page, '.join-qr img')).toBeLessThanOrEqual(120);
  await guest.context().close();
});

test('on a laptop the host screen fits the window and only the list scrolls', async ({ page, browser, baseURL }) => {
  await page.setViewportSize({ width: 1280, height: 640 });
  const code = await createParty(page);
  const guest = await guestWithQueue(page, browser, baseURL!, code, 9);
  await page.getByRole('button', { name: 'Start party' }).click();
  await expect(page.getByTestId('queue-item').first()).toBeVisible();

  expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBeLessThanOrEqual(0);
  const queue = await page.locator('.host .browse').evaluate((el) => ({ scroll: el.scrollHeight, client: el.clientHeight }));
  expect(queue.scroll).toBeGreaterThan(queue.client);
  expect(queue.client).toBeGreaterThanOrEqual(150);
  expect(await width(page, '.join-qr img')).toBeLessThanOrEqual(120);
  expect(await page.getByTestId('party-code').evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeLessThanOrEqual(40);
  await expect(page.getByRole('button', { name: 'End party' })).toBeInViewport();
  await guest.context().close();
});
