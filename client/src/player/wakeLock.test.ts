// @vitest-environment jsdom
import { afterEach, expect, test, vi } from 'vitest';
import { keepAwake } from './wakeLock';

afterEach(() => { delete (navigator as { wakeLock?: unknown }).wakeLock; });

test('is a no-op where wake lock is unsupported', async () => {
  const release = await keepAwake();
  expect(() => release()).not.toThrow();
});

test('re-requests when the page becomes visible again, until released', async () => {
  const lock = { release: vi.fn().mockResolvedValue(undefined) };
  const request = vi.fn().mockResolvedValue(lock);
  Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true });
  const release = await keepAwake();
  expect(request).toHaveBeenCalledWith('screen');
  document.dispatchEvent(new Event('visibilitychange'));
  await Promise.resolve();
  expect(request).toHaveBeenCalledTimes(2);
  release();
  expect(lock.release).toHaveBeenCalled();
  document.dispatchEvent(new Event('visibilitychange'));
  expect(request).toHaveBeenCalledTimes(2);
});
