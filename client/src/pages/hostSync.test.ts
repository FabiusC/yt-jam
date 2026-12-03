import { describe, expect, test } from 'vitest';
import type { PartyState, QueueItem } from '@yt-jam/shared';
import { item } from '../test-utils';
import { nextPlayerAction } from './hostSync';

const state = (nowPlaying: QueueItem | null, positionSec = 0): PartyState => ({
  code: 'ABCDEF', version: 1, serverNow: 0, nowPlaying,
  playback: { state: nowPlaying ? 'playing' : 'idle', positionSec, updatedAt: 0 }, queue: [], history: [],
});

describe('nextPlayerAction', () => {
  test('loads new nowPlaying', () => {
    expect(nextPlayerAction('item1', state(item(2), 40))).toEqual(
      { kind: 'load', videoId: item(2).videoId, itemId: 'item2', startSec: 0 });
  });

  test('none when same item already loaded', () => {
    expect(nextPlayerAction('item1', state(item(1), 40))).toEqual({ kind: 'none' });
  });

  test('stop when nowPlaying null', () => {
    expect(nextPlayerAction('item1', state(null))).toEqual({ kind: 'stop' });
  });

  test('resumes at positionSec when loadedItemId is null', () => {
    expect(nextPlayerAction(null, state(item(1), 40))).toEqual(
      { kind: 'load', videoId: item(1).videoId, itemId: 'item1', startSec: 40 });
  });
});
