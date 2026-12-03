// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { item } from '../test-utils';
import NowPlaying from './NowPlaying';

beforeEach(() => vi.useFakeTimers());
afterEach(() => { cleanup(); vi.useRealTimers(); });

const elapsed = () => screen.getByTestId('elapsed').textContent;

describe('NowPlaying', () => {
  test('adds server-side age to the position and ticks while playing', () => {
    render(<NowPlaying item={item(1)} playback={{ state: 'playing', positionSec: 10, updatedAt: 1000 }} serverNow={4000} />);
    expect(screen.getByTestId('now-playing-title').textContent).toBe('Song 1');
    expect(elapsed()).toBe('0:13');
    act(() => { vi.advanceTimersByTime(2000); });
    expect(elapsed()).toBe('0:15');
  });

  test('stays put while paused', () => {
    render(<NowPlaying item={item(1)} playback={{ state: 'paused', positionSec: 10, updatedAt: 1000 }} serverNow={9000} />);
    act(() => { vi.advanceTimersByTime(3000); });
    expect(elapsed()).toBe('0:10');
  });

  test('never runs past the end of the song', () => {
    render(<NowPlaying item={item(1)} playback={{ state: 'playing', positionSec: 199, updatedAt: 0 }} serverNow={60000} />);
    expect(elapsed()).toBe('3:20');
  });

  test('says when nothing is playing', () => {
    render(<NowPlaying item={null} playback={{ state: 'idle', positionSec: 0, updatedAt: 0 }} serverNow={0} />);
    screen.getByText('Nothing playing');
  });
});
