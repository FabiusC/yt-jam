// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createFakePlayer } from './fake';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

test('plays then ends a track after 2 s, holding while paused', () => {
  const player = createFakePlayer(document.createElement('div'));
  const events: string[] = [];
  player.on('playing', () => events.push('playing'));
  player.on('paused', () => events.push('paused'));
  player.on('ended', () => events.push('ended'));
  player.load('videoxxxxxx', 10);
  vi.advanceTimersByTime(1500);
  expect(events).toEqual(['playing']);
  expect(player.getPositionSec()).toBeCloseTo(11.5);
  player.pause();
  vi.advanceTimersByTime(5000);
  expect(events).toEqual(['playing', 'paused']);
  player.play();
  vi.advanceTimersByTime(500);
  expect(events).toEqual(['playing', 'paused', 'playing', 'ended']);
});
