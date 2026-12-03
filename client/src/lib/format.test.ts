import { expect, test } from 'vitest';
import { formatDuration } from './format';

test('formatDuration', () => {
  expect(formatDuration(253)).toBe('4:13');
  expect(formatDuration(3720)).toBe('1:02:00');
  expect(formatDuration(5)).toBe('0:05');
});
