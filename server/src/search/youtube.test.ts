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
      part: 'snippet', videoEmbeddable: 'true', videoCategoryId: '10', type: 'video', maxResults: '25',
      q: 'daft & punk', key: 'KEY',
    });
    expect(urls[1].pathname).toBe('/youtube/v3/videos');
    expect(urls[1].searchParams.get('part')).toBe('snippet,contentDetails,status');
    expect(urls[1].searchParams.get('id')).toBe(A);
  });

  test('search drops non-embeddable', async () => {
    const { provider } = stub({ body: found(A, B) }, { body: { items: [video(A, false), video(B)] } });
    expect(await provider.search('x')).toEqual([
      { videoId: B, title: `T ${B}`, channel: 'Chan', durationSec: 253, thumbnail: `https://img/${B}`, kind: 'other' },
    ]);
  });

  test('search keeps relevance order', async () => {
    const { provider } = stub({ body: found(B, A) }, { body: { items: [video(A), video(B)] } });
    expect((await provider.search('x')).map((v) => v.videoId)).toEqual([B, A]);
  });

  test('search puts album versions before video clips', async () => {
    const clip = { ...video(A), snippet: { ...video(A).snippet, title: 'Song (Official Video)' } };
    const topic = { ...video(B), snippet: { ...video(B).snippet, channelTitle: 'Artist - Topic' } };
    const { provider } = stub({ body: found(A, B) }, { body: { items: [clip, topic] } });
    expect((await provider.search('x')).map((v) => v.kind)).toEqual(['album', 'video']);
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

describe('YouTubeProvider popular songs', () => {
  const named = (id: string, title: string, channelTitle: string) =>
    ({ ...video(id), snippet: { ...video(id).snippet, title, channelTitle } });
  const listed = (...ids: string[]) => ({ items: ids.map((videoId) => ({ contentDetails: { videoId } })) });

  test('popular lists each channel and loads all details in one call', async () => {
    const { urls, provider } = stub({ body: listed(A) }, { body: listed(B) }, { body: { items: [video(A), video(B)] } });
    const got = await provider.popular(['UCone', 'UCtwo']);
    expect(got.map((l) => l.map((v) => v.videoId))).toEqual([[A], [B]]);
    expect(urls.map((u) => u.pathname.split('/').pop())).toEqual(['playlistItems', 'playlistItems', 'videos']);
    expect(urls[0].searchParams.get('playlistId')).toBe('UULPone');
    expect(urls[2].searchParams.get('id')).toBe(`${A},${B}`);
  });

  test('a channel without a popular list is just empty', async () => {
    const { provider } = stub({ status: 404, body: { error: { errors: [{ reason: 'playlistNotFound' }] } } });
    expect(await provider.popular(['UCone'])).toEqual([[]]);
  });

  test('popular reports a spent quota', async () => {
    const { provider } = stub({ status: 403, body: { error: { errors: [{ reason: 'quotaExceeded' }] } } });
    await expect(provider.popular(['UCone'])).rejects.toMatchObject({ code: 'QUOTA_EXCEEDED' });
  });
});

describe('YouTubeProvider finding an artist channel', () => {
  const upload = (id: string, title: string, channelTitle: string, channelId: string, description = '') =>
    ({ ...video(id), snippet: { ...video(id).snippet, title, channelTitle, channelId, description } });
  const handle = (id: string, title: string, subscriberCount = '5000') => ({ items: [{ id, snippet: { title }, statistics: { subscriberCount } }] });
  const CREDIT = 'Provided to YouTube by C418\n\nAria Math \u00b7 C418\n\nMinecraft - Volume Beta';

  test('learns channels from every search result, even ones it does not return', async () => {
    const clips = ['c1', 'c2', 'c3', 'c4'].map((n) => upload(n, 'Band - Song (Official Video)', 'BandVEVO', 'UCband'));
    const { urls, provider } = stub({ body: found('c1', 'c2', 'c3', 'c4') }, { body: { items: clips } });
    await provider.search('band');
    expect(await provider.findChannel({ title: 'Song', channel: 'Band - Topic' })).toBe('UCband');
    expect(urls).toHaveLength(2);
  });

  test("an artist's own channel counts although its titles do not name the artist", async () => {
    const own = upload('o1', 'Minecraft Volume Alpha - 18 - Sweden', 'C418', 'UCown');
    const { provider } = stub({ body: { items: [own] } }, { body: { items: [] } }, { body: { items: [] } });
    await provider.getVideo('o1');
    expect(await provider.findChannel({ title: own.snippet.title, channel: 'C418' })).toBe('UCown');
  });

  test('follows the artist credited on a Topic track to their channel, asking YouTube once', async () => {
    const track = upload('t1', 'Aria Math', 'Daniel Rosenfeld - Topic', 'UCtopic', CREDIT);
    const { urls, provider } = stub(
      { body: { items: [track] } }, { body: { items: [] } }, { body: handle('UCc418', 'C418') },
    );
    await provider.getVideo('t1');
    const seed = { title: 'Aria Math', channel: 'Daniel Rosenfeld - Topic' };
    expect(await provider.findChannel(seed)).toBe('UCc418');
    expect(await provider.findChannel(seed)).toBe('UCc418');
    expect(urls.slice(1).map((u) => u.searchParams.get('forHandle'))).toEqual(['@danielrosenfeld', '@c418']);
  });

  test.each([
    ['another name', handle('UCx', 'Somebody Else')],
    ['hardly any followers', handle('UCx', 'Band', '12')],
  ])('ignores a handle with %s', async (_why, body) => {
    const { provider } = stub({ body });
    expect(await provider.findChannel({ title: 'Song', channel: 'Band - Topic' })).toBeUndefined();
  });
});
