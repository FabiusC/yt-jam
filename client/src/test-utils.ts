import type { QueueItem, VideoInfo } from '@yt-jam/shared';

export const video = (n: number): VideoInfo => ({
  videoId: `video${n}`.padEnd(11, 'x'), title: `Song ${n}`, channel: `Band ${n}`,
  durationSec: 200, thumbnail: `https://img.example/${n}.jpg`,
});

export const item = (n: number, addedById = 'g1'): QueueItem => ({
  ...video(n), id: `item${n}`, addedById, addedByName: addedById === 'g1' ? 'Ana' : 'Beto', addedAt: n,
});
