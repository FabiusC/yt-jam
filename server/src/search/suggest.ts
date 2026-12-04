import type { VideoInfo } from '@yt-jam/shared';
import { songKey } from './artist.js';
import type { SearchProvider } from './types.js';

const MAX = 12;
const MIN_SEC = 60; // shorts
const MAX_SEC = 600; // long mixes and concerts

/** Popular songs by the artist of `seed` that the party does not have yet, video clips last. */
export async function suggest(provider: SearchProvider, seed: VideoInfo, party: VideoInfo[]): Promise<VideoInfo[]> {
  const channel = await provider.findChannel?.(seed);
  if (!channel || !provider.popular) return [];
  const [found = []] = await provider.popular([channel]);
  const ids = new Set(party.map((v) => v.videoId));
  const songs = new Set(party.map((v) => songKey(v.title)));
  const picks = found.filter((v) => {
    const song = songKey(v.title);
    if (ids.has(v.videoId) || songs.has(song) || v.durationSec < MIN_SEC || v.durationSec > MAX_SEC) return false;
    songs.add(song);
    return true;
  }).slice(0, MAX);
  return picks.sort((a, b) => Number(a.kind === 'video') - Number(b.kind === 'video'));
}
