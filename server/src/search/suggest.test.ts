import { describe, expect, test, vi } from 'vitest';
import type { VideoInfo } from '@yt-jam/shared';
import { suggest } from './suggest.js';
import type { SearchProvider } from './types.js';

const v = (videoId: string, title: string, channel: string, extra: Partial<VideoInfo> = {}): VideoInfo =>
  ({ videoId, title, channel, durationSec: 200, thumbnail: 'u', kind: 'other', ...extra });

function provider(lists: Record<string, VideoInfo[]>) {
  const popular = vi.fn(async (ids: string[]) => ids.map((id) => lists[id] ?? []));
  const p: SearchProvider = {
    search: async () => [], getVideo: async () => { throw new Error('unused'); },
    findChannel: async (x) => (lists[x.channel] ? x.channel : undefined),
    popular,
  };
  return { p, popular };
}
const ids = (list: VideoInfo[]) => list.map((x) => x.videoId);

describe('suggest', () => {
  test('offers the popular songs of that artist, leaving out what the party has, shorts, mixes and repeats', async () => {
    const { p, popular } = provider({
      A: [
        v('s1', 'same upload', 'A'), v('a2', 'A - Espresso (Official Video)', 'A'), v('a3', 'short', 'A', { durationSec: 30 }),
        v('a4', 'mix', 'A', { durationSec: 3600 }), v('a5', 'Taste', 'A'), v('a6', 'Taste (Lyrics)', 'A'),
      ],
    });
    const seed = v('s1', 'Espresso', 'A');
    expect(ids(await suggest(p, seed, [seed]))).toEqual(['a5']);
    expect(popular.mock.calls).toEqual([[['A']]]);
  });

  test('video clips come last and there are at most 12', async () => {
    const { p } = provider({ A: Array.from({ length: 15 }, (_, i) => v(`a${i}`, `Song ${i}`, 'A', { kind: i % 2 ? 'other' : 'video' })) });
    const got = await suggest(p, v('s', 't', 'A'), []);
    expect(got).toHaveLength(12);
    expect(got.map((x) => x.kind)).toEqual([...Array(6).fill('other'), ...Array(6).fill('video')]);
  });

  test('an unknown artist costs no call', async () => {
    const { p, popular } = provider({});
    expect(await suggest(p, v('s', 't', 'nobody'), [])).toEqual([]);
    expect(popular).not.toHaveBeenCalled();
  });
});
