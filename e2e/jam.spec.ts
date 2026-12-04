import { devices, expect, test, type Browser, type Page } from '@playwright/test';

const { defaultBrowserType: _ignored, ...iPhone } = devices['iPhone 13'];

async function createParty(page: Page): Promise<string> {
  await page.goto('/');
  await page.getByRole('button', { name: 'Start a party' }).click();
  await page.waitForURL(/\/host\/[A-Z0-9]{6}$/);
  return page.url().split('/').pop()!;
}

async function joinAsAna(browser: Browser, baseURL: string, code: string): Promise<Page> {
  const context = await browser.newContext({ ...iPhone, baseURL });
  const page = await context.newPage();
  await page.goto(`/j/${code}`);
  await page.getByLabel('Your name').fill('Ana');
  await page.getByRole('button', { name: 'Join the jam' }).click();
  await page.getByLabel('Search songs').fill('daft');
  await page.getByLabel('Search songs').press('Enter');
  await expect(page.getByTestId('result')).toHaveCount(5);
  return page;
}

const result = (page: Page, title: string) => page.getByTestId('result').filter({ hasText: title });

test('guest add appears on host within 1s', async ({ page, browser, baseURL }) => {
  const code = await createParty(page);
  await page.getByRole('button', { name: 'Start party' }).click();
  await expect(page.getByTestId('party-code')).toHaveText(code);
  const guest = await joinAsAna(browser, baseURL!, code);

  await result(guest, 'daft #1').getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByTestId('now-playing-title')).toHaveText('daft #1', { timeout: 1000 });
  await guest.context().close();
});

test('play next jumps the queue', async ({ page, browser, baseURL }) => {
  // The host never presses "Start party", so no player exists and no track ends mid-test.
  const code = await createParty(page);
  const guest = await joinAsAna(browser, baseURL!, code);

  for (const title of ['daft #1', 'daft #2', 'daft #3']) {
    await result(guest, title).getByRole('button', { name: 'Add', exact: true }).click();
  }
  await expect(page.getByTestId('queue-item')).toHaveCount(2);
  await result(guest, 'daft #4').getByRole('button', { name: 'Play next' }).click();
  await guest.getByRole('button', { name: 'Close results' }).click();
  await expect(guest.getByTestId('queue-title')).toHaveText(['daft #4', 'daft #2', 'daft #3']);
  await guest.context().close();
});

test('track advances when it ends', async ({ page, browser, baseURL }) => {
  const code = await createParty(page);
  const guest = await joinAsAna(browser, baseURL!, code);
  for (const title of ['daft #1', 'daft #2']) {
    await result(guest, title).getByRole('button', { name: 'Add', exact: true }).click();
  }
  await expect(page.getByTestId('queue-item')).toHaveCount(1);

  await page.getByRole('button', { name: 'Start party' }).click();
  await expect(page.getByTestId('now-playing-title')).toHaveText('daft #1');
  await expect(page.getByTestId('now-playing-title')).toHaveText('daft #2', { timeout: 8000 });
  await expect(guest.getByTestId('now-playing-title')).toHaveText('daft #2');
  await guest.context().close();
});
