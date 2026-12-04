import { devices, expect, test } from '@playwright/test';

const { defaultBrowserType: _ignored, ...iPhone } = devices['iPhone 13'];

test('a guest searches with Enter, skips, goes back, and replays a played song', async ({ page, browser, baseURL }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Start a party' }).click();
  await page.waitForURL(/\/host\/[A-Z0-9]{6}$/);
  const code = page.url().split('/').pop()!;
  const guest = await (await browser.newContext({ ...iPhone, baseURL })).newPage();
  await guest.goto(`/j/${code}`);
  await guest.getByLabel('Your name').fill('Ana');
  await guest.getByRole('button', { name: 'Join the jam' }).click();

  await guest.getByLabel('Search songs').fill('daf');
  await guest.getByLabel('Search songs').press('Enter');
  await expect(guest.getByTestId('result')).toHaveCount(5);
  for (const n of [1, 2, 3]) {
    await guest.getByTestId('result').filter({ hasText: `daf #${n}` }).getByRole('button', { name: 'Add', exact: true }).click();
  }
  await guest.getByRole('button', { name: 'Close results' }).click();
  const hostNow = page.getByTestId('now-playing-title');
  await expect(hostNow).toHaveText('daf #1');

  await guest.getByRole('button', { name: 'Skip song' }).click();
  await expect(hostNow).toHaveText('daf #2');
  await guest.getByRole('button', { name: 'Previous song' }).click();
  await expect(hostNow).toHaveText('daf #1');
  await expect(guest.getByTestId('queue-title')).toHaveText(['daf #2', 'daf #3']);

  await guest.getByRole('button', { name: 'Skip song' }).click();
  await guest.getByText(/^Played/).click();
  await guest.getByRole('button', { name: 'Play again next: daf #1' }).click();
  await guest.getByRole('button', { name: 'Up next', exact: true }).click();
  await expect(guest.getByTestId('queue-title')).toHaveText(['daf #1', 'daf #3']);
  await guest.context().close();
});
