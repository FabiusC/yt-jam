import { describe, expect, test } from 'vitest';
import { YouTubeProvider } from './youtube.js';

const A = 'aaaaaaaaaaa';
const B = 'bbbbbbbbbbb';

function video(id: string, embeddable = true) {
  return {
    id,
    snippet: { title: `T ${id}`, channelTitle: 'Chan', thumbnails: { medium: { url: `https://img/${id}` } } },
    contentDetails: { duration: 'PT4M13S' },
    status: { embeddable },
  };
}
const found = (...ids: string[]) => ({ items: ids.map((videoId) => ({ id: { videoId } })) });

function stub(...responses: Array<{ status?: number; body: unknown }>) {
  const urls: URL[] = [];
  const fetchFn = (async (input: string | URL) => {
    urls.push(new URL(String(input)));
    const r = responses[urls.length - 1];
    return new Response(JSON.stringify(r.body), { status: r.status ?? 200 });
  }) as typeof fetch;
  return { urls, provider: new YouTubeProvider('KEY', fetchFn) };
}

describe('YouTubeProvider', () => {
  test('search sends embeddable+music params', async () => {
    const { urls, provider } = stub({ body: found(A) }, { body: { items: [video(A)] } });
    await provider.search('daft & punk');
    const first = urls[0];
    expect(first.pathname).toBe('/youtube/v3/search');
    expect(Object.fromEntries(first.searchParams)).toMatchObject({
      part: 'snippet', videoEmbeddable: 'true', videoCategoryId: '10', type: 'video', maxResults: '10',
      q: 'daft & punk', key: 'KEY',
    });
    expect(urls[1].pathname).toBe('/youtube/v3/videos');
    expect(urls[1].searchParams.get('part')).toBe('snippet,contentDetails,status');
    expect(urls[1].searchParams.get('id')).toBe(A);
  });

  test('search drops non-embeddable', async () => {
    const { provider } = stub({ body: found(A, B) }, { body: { items: [video(A, false), video(B)] } });
    expect(await provider.search('x')).toEqual([
      { videoId: B, title: `T ${B}`, channel: 'Chan', durationSec: 253, thumbnail: `https://img/${B}` },
    ]);
  });

  test('search keeps relevance order', async () => {
    const { provider } = stub({ body: found(B, A) }, { body: { items: [video(A), video(B)] } });
    expect((await provider.search('x')).map((v) => v.videoId)).toEqual([B, A]);
  });

  test('empty search makes no videos call', async () => {
    const { urls, provider } = stub({ body: { items: [] } });
    expect(await provider.search('x')).toEqual([]);
    expect(urls.length).toBe(1);
  });

  test('quota error maps to QUOTA_EXCEEDED', async () => {
    const { provider } = stub({ status: 403, body: { error: { errors: [{ reason: 'quotaExceeded' }] } } });
    await expect(provider.search('x')).rejects.toMatchObject({ code: 'QUOTA_EXCEEDED' });
  });

  test('other failures map to UPSTREAM without leaking the key', async () => {
    const { provider } = stub({ status: 403, body: { error: { errors: [{ reason: 'keyInvalid' }] } } });
    const error = await provider.search('x').catch((e: Error) => e);
    expect(error).toMatchObject({ code: 'UPSTREAM' });
    expect(String((error as Error).message)).not.toContain('KEY');
    const offline = new YouTubeProvider('KEY', (async () => { throw new TypeError('fetch failed'); }) as typeof fetch);
    await expect(offline.getVideo(A)).rejects.toMatchObject({ code: 'UPSTREAM' });
  });

  test('getVideo returns the video', async () => {
    const { urls, provider } = stub({ body: { items: [video(A)] } });
    expect(await provider.getVideo(A)).toMatchObject({ videoId: A, durationSec: 253 });
    expect(urls.length).toBe(1);
  });

  test.each([[[]], [[video(A, false)]]])('getVideo missing or not embeddable is VIDEO_UNAVAILABLE', async (items) => {
    const { provider } = stub({ body: { items } });
    await expect(provider.getVideo(A)).rejects.toMatchObject({ code: 'VIDEO_UNAVAILABLE' });
  });
});
