import { describe, expect, test } from 'vitest';
import { RateLimiter } from './rateLimit.js';

describe('RateLimiter', () => {
  test('limit 2 per 1000ms', () => {
    const r = new RateLimiter(2, 1000);
    expect(r.check('a', 0)).toBe(true);
    expect(r.check('a', 1)).toBe(true);
    expect(r.check('a', 2)).toBe(false);
    expect(r.check('a', 1001)).toBe(true);
  });

  test('keys are independent', () => {
    const r = new RateLimiter(1, 1000);
    expect(r.check('a', 0)).toBe(true);
    expect(r.check('b', 0)).toBe(true);
  });

  test('isLimited does not consume; record does', () => {
    const r = new RateLimiter(1, 1000);
    expect(r.isLimited('a', 0)).toBe(false);
    expect(r.isLimited('a', 0)).toBe(false);
    r.record('a', 0);
    expect(r.isLimited('a', 999)).toBe(true);
    expect(r.isLimited('a', 1000)).toBe(false);
  });

  test('prune drops expired keys', () => {
    const r = new RateLimiter(1, 1000);
    r.record('a', 0);
    r.record('b', 900);
    r.prune(1000);
    expect(r.size).toBe(1);
  });
});
