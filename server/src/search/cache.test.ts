import { describe, expect, test, vi } from 'vitest';
import type { VideoInfo } from '@yt-jam/shared';
import { CachedProvider } from './cache.js';
import { SearchError } from './types.js';

const info = (videoId: string): VideoInfo =>
  ({ videoId, title: 't', channel: 'c', durationSec: 1, thumbnail: 'u' });

function inner() {
  return {
    search: vi.fn(async (_q: string) => [info('aaaaaaaaaaa')]),
    getVideo: vi.fn(async (id: string) => info(id)),
  };
}

describe('CachedProvider', () => {
  test('same normalized query hits cache', async () => {
    const i = inner();
    const c = new CachedProvider(i);
    await c.search('  Daft  PUNK ');
    await c.search('daft punk');
    expect(i.search).toHaveBeenCalledTimes(1);
  });

  test('expires after ttl', async () => {
    const i = inner();
    let t = 0;
    const c = new CachedProvider(i, 1000, () => t);
    await c.search('x');
    await c.getVideo('bbbbbbbbbbb');
    t = 999;
    await c.search('x');
    await c.getVideo('bbbbbbbbbbb');
    expect(i.search).toHaveBeenCalledTimes(1);
    expect(i.getVideo).toHaveBeenCalledTimes(1);
    t = 1000;
    await c.search('x');
    await c.getVideo('bbbbbbbbbbb');
    expect(i.search).toHaveBeenCalledTimes(2);
    expect(i.getVideo).toHaveBeenCalledTimes(2);
  });

  test('search results answer getVideo without another upstream call', async () => {
    const i = inner();
    const c = new CachedProvider(i);
    await c.search('x');
    expect(await c.getVideo('aaaaaaaaaaa')).toEqual(info('aaaaaaaaaaa'));
    expect(i.getVideo).not.toHaveBeenCalled();
  });

  test('errors are not cached', async () => {
    const i = inner();
    i.search.mockRejectedValueOnce(new SearchError('QUOTA_EXCEEDED'));
    const c = new CachedProvider(i);
    await expect(c.search('x')).rejects.toMatchObject({ code: 'QUOTA_EXCEEDED' });
    expect(await c.search('x')).toHaveLength(1);
  });
});
