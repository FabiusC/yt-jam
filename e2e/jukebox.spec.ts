import { devices, expect, test } from '@playwright/test';

const { defaultBrowserType: _ignored, ...iPhone } = devices['iPhone 13'];

test('artist tabs suggest songs, and tapping the song on top opens the big player', async ({ page, browser, baseURL }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Start a party' }).click();
  await page.waitForURL(/\/host\/[A-Z0-9]{6}$/);
  const code = page.url().split('/').pop()!;
  const guest = await (await browser.newContext({ ...iPhone, baseURL })).newPage();
  await guest.goto(`/j/${code}`);
  await guest.getByLabel('Your name').fill('Ana');
  await guest.getByRole('button', { name: 'Join the jam' }).click();
  await guest.getByLabel('Search songs').fill('daft');
  await guest.getByLabel('Search songs').press('Enter');
  await guest.getByTestId('result').filter({ hasText: 'daft #1' }).getByRole('button', { name: 'Add', exact: true }).click();
  await guest.getByRole('button', { name: 'Close results' }).click();

  await guest.getByRole('tab', { name: /Playing/ }).click();
  await expect(guest.getByTestId('suggestion')).toHaveCount(6);
  await guest.getByRole('button', { name: 'Add Fake hit #2' }).click();
  await expect(guest.getByTestId('suggestion')).toHaveCount(5);
  await guest.getByRole('tab', { name: /Up next/ }).click();
  await expect(guest.getByTestId('queue-title')).toHaveText(['Fake hit #2']);

  await guest.getByRole('button', { name: 'Open the player' }).click();
  await expect(guest.getByRole('tab')).toHaveCount(0);
  await expect(guest.getByRole('button', { name: 'Restart song' })).toBeVisible();
  await expect(guest.getByTestId('queue-title')).toBeInViewport();
  await guest.getByRole('button', { name: 'Close the player' }).click();
  await expect(guest.getByRole('tab')).toHaveCount(4);
  await expect(guest.getByLabel('Search songs')).toBeInViewport();
  await guest.context().close();
});
