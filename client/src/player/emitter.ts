import type { Player } from './types';

type PlayerEvent = 'ended' | 'playing' | 'paused' | 'error';

export function createEmitter() {
  const listeners: Partial<Record<PlayerEvent, ((code: number) => void)[]>> = {};
  return {
    on: ((ev: PlayerEvent, cb: (code: number) => void) => {
      (listeners[ev] ??= []).push(cb);
    }) as Player['on'],
    emit: (ev: PlayerEvent, code = 0) => listeners[ev]?.forEach((cb) => cb(code)),
  };
}
