import { createEmitter } from './emitter';
import type { Player } from './types';

const TRACK_MS = 2000;

/** Stand-in for YouTube in end-to-end tests: every track ends after 2 s of playing. */
export function createFakePlayer(el: HTMLElement): Player {
  const { on, emit } = createEmitter();
  let positionSec = 0;
  let playedMs = 0;
  let since: number | null = null; // set while playing
  let loaded = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const running = () => (since === null ? 0 : Date.now() - since);
  const halt = () => {
    clearTimeout(timer);
    playedMs += running();
    since = null;
  };
  const play = () => {
    if (!loaded || since !== null) return;
    since = Date.now();
    emit('playing');
    timer = setTimeout(() => {
      halt();
      loaded = false;
      emit('ended');
    }, TRACK_MS - playedMs);
  };

  return {
    on,
    load(videoId, startSec) {
      halt();
      loaded = true;
      playedMs = 0;
      positionSec = startSec;
      el.textContent = `Fake player: ${videoId}`;
      // Like the real player, report playback after load() returns.
      timer = setTimeout(play, 0);
    },
    play,
    pause() {
      clearTimeout(timer);
      if (since === null) return;
      halt();
      emit('paused');
    },
    getPositionSec: () => positionSec + (playedMs + running()) / 1000,
  };
}
