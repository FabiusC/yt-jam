export interface Player {
  load(videoId: string, startSec: number): void;
  play(): void;
  pause(): void;
  getPositionSec(): number;
  on(ev: 'ended' | 'playing' | 'paused', cb: () => void): void;
  on(ev: 'error', cb: (code: number) => void): void;
}
