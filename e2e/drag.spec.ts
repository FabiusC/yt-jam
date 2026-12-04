import { devices, expect, test, type Browser, type Page } from '@playwright/test';

const { defaultBrowserType: _ignored, ...iPhone } = devices['iPhone 13'];

async function guestWithQueue(page: Page, browser: Browser, baseURL: string) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Start a party' }).click();
  await page.waitForURL(/\/host\/[A-Z0-9]{6}$/);
  const code = page.url().split('/').pop()!;
  const context = await browser.newContext({ ...iPhone, baseURL });
  const guest = await context.newPage();
  await guest.goto(`/j/${code}`);
  await guest.getByLabel('Your name').fill('Ana');
  await guest.getByRole('button', { name: 'Join the jam' }).click();
  await guest.getByLabel('Search songs').fill('daft');
  await guest.getByLabel('Search songs').press('Enter');
  for (const n of [1, 2, 3, 4]) {
    await guest.getByTestId('result').filter({ hasText: `daft #${n}` }).getByRole('button', { name: 'Add', exact: true }).click();
    await expect(page.getByTestId('queue-item')).toHaveCount(n - 1); // results cover the guest's own queue
  }
  await guest.getByRole('button', { name: 'Close results' }).click();
  return guest;
}

const centre = async (page: Page, name: string) => {
  const box = (await page.getByRole('button', { name: `Drag to reorder ${name}` }).boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

test('a guest drags a song with a finger and the host sees the new order', async ({ page, browser, baseURL }) => {
  const guest = await guestWithQueue(page, browser, baseURL!);
  const from = await centre(guest, 'daft #3');
  const to = await centre(guest, 'daft #2');
  const touch = await guest.context().newCDPSession(guest);
  const send = (type: string, y?: number) =>
    touch.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints: y === undefined ? [] : [{ x: from.x, y }] });
  await send('touchStart', from.y);
  for (let i = 1; i <= 12; i++) {
    await send('touchMove', from.y + ((to.y - 10 - from.y) * i) / 12);
    await guest.waitForTimeout(30);
  }
  await send('touchEnd');
  await expect(guest.getByTestId('queue-title')).toHaveText(['daft #3', 'daft #2', 'daft #4']);
  await page.getByRole('button', { name: 'Start party' }).click();
  await expect(page.getByTestId('queue-title').first()).toHaveText(/daft #3|daft #2/);
  await guest.context().close();
});

test('the host drags with a mouse and reorders with the keyboard', async ({ page, browser, baseURL }) => {
  const guest = await guestWithQueue(page, browser, baseURL!);
  await expect(page.getByTestId('party-code')).toBeAttached();
  // The player is not started, so no track ends; hide the overlay to reach the queue.
  await page.addStyleTag({ content: '.start-overlay { display: none }' });
  const from = await centre(page, 'daft #4');
  const to = await centre(page, 'daft #2');
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y - 10, { steps: 12 });
  await page.mouse.up();
  await expect(guest.getByTestId('queue-title')).toHaveText(['daft #4', 'daft #2', 'daft #3']);

  await page.getByRole('button', { name: 'Drag to reorder daft #3' }).focus();
  await page.keyboard.press('Space');
  await page.waitForTimeout(100);
  await page.keyboard.press('ArrowUp');
  await page.waitForTimeout(100);
  await page.keyboard.press('Space');
  await expect(guest.getByTestId('queue-title')).toHaveText(['daft #4', 'daft #3', 'daft #2']);
  await guest.context().close();
});
