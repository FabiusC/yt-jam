import { createFakePlayer } from './fake';
import type { Player } from './types';
import { createYouTubePlayer } from './youtube';

export type { Player };

export function createPlayer(el: HTMLElement): Promise<Player> {
  return import.meta.env.VITE_FAKE_PLAYER === '1'
    ? Promise.resolve(createFakePlayer(el))
    : createYouTubePlayer(el);
}
