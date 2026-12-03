import type { PartyState } from '@yt-jam/shared';

export type PlayerAction =
  | { kind: 'load'; videoId: string; itemId: string; startSec: number }
  | { kind: 'stop' }
  | { kind: 'none' };

/** What the host player must do so that it matches the party state. */
export function nextPlayerAction(loadedItemId: string | null, state: PartyState): PlayerAction {
  const now = state.nowPlaying;
  if (!now) return { kind: 'stop' };
  if (now.id === loadedItemId) return { kind: 'none' };
  // Nothing loaded yet means the page was just opened or refreshed: resume where the party is.
  const startSec = loadedItemId === null ? state.playback.positionSec : 0;
  return { kind: 'load', videoId: now.videoId, itemId: now.id, startSec };
}
