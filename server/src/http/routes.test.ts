import { afterEach, describe, expect, test } from 'vitest';
import { buildApp } from '../app.js';
import { addSong } from '../party/party.js';
import { FakeProvider } from '../search/fake.js';
import { SearchError, type SearchProvider } from '../search/types.js';

type Built = Awaited<ReturnType<typeof buildApp>>;
let built: Built;
let clock = 0;

async function setup(provider: SearchProvider = new FakeProvider()) {
  clock = 1000;
  built = await buildApp({ provider, now: () => clock });
  const res = await built.app.inject({ method: 'POST', url: '/api/parties' });
  const { code, hostToken } = res.json() as { code: string; hostToken: string };
  const headers = { 'x-party-code': code, 'x-token': hostToken };
  const search = (q: string, h: Record<string, string> = headers) =>
    built.app.inject({ method: 'GET', url: `/api/search?q=${encodeURIComponent(q)}`, headers: h });
  return { code, hostToken, headers, search };
}

const failing = (code: SearchError['code']): SearchProvider => ({
  search: async () => { throw new SearchError(code); },
  getVideo: async () => { throw new SearchError(code); },
});

afterEach(async () => {
  await built.app.close();
});

describe('routes', () => {
  test('healthz', async () => {
    await setup();
    const res = await built.app.inject({ method: 'GET', url: '/healthz' });
    expect([res.statusCode, res.body]).toEqual([200, 'ok']);
  });

  test('401 without party token', async () => {
    const { code, hostToken, search } = await setup();
    for (const h of [
      {}, { 'x-party-code': code }, { 'x-token': hostToken },
      { 'x-party-code': code, 'x-token': 'nope' }, { 'x-party-code': '000000', 'x-token': hostToken },
    ] as Record<string, string>[]) {
      expect((await search('daft', h)).statusCode).toBe(401);
    }
  });

  test('host and guest tokens can search; code is case-insensitive', async () => {
    const { code, search } = await setup();
    const host = await search('daft');
    expect(host.statusCode).toBe(200);
    expect(host.json()).toHaveLength(5);
    built.store.findByCode(code)!.guests.set('guest-token', { id: 'g', token: 'guest-token', name: 'Ana' });
    const guest = await search('daft', { 'x-party-code': code.toLowerCase(), 'x-token': 'guest-token' });
    expect(guest.statusCode).toBe(200);
  });

  test('400 on a missing, blank or oversized query', async () => {
    const { headers, search } = await setup();
    expect((await built.app.inject({ method: 'GET', url: '/api/search', headers })).statusCode).toBe(400);
    expect((await search('   ')).statusCode).toBe(400);
    expect((await search('x'.repeat(501))).statusCode).toBe(400);
    const twice = await built.app.inject({ method: 'GET', url: '/api/search?q=a&q=b', headers });
    expect([twice.statusCode, twice.json()]).toEqual([400, { error: 'INVALID' }]);
  });

  test('pasted link returns single video', async () => {
    const { search } = await setup();
    const res = await search('https://youtu.be/dQw4w9WgXcQ');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toHaveLength(1);
    expect(res.json()[0].videoId).toBe('dQw4w9WgXcQ');
  });

  test('unplayable pasted link is 404 VIDEO_UNAVAILABLE', async () => {
    const { search } = await setup(failing('VIDEO_UNAVAILABLE'));
    const res = await search('https://youtu.be/dQw4w9WgXcQ');
    expect([res.statusCode, res.json()]).toEqual([404, { error: 'VIDEO_UNAVAILABLE' }]);
  });

  test('an 11-letter word that is not a video is searched for', async () => {
    const fake = new FakeProvider();
    const { search } = await setup({
      search: (q) => fake.search(q),
      getVideo: async () => { throw new SearchError('VIDEO_UNAVAILABLE'); },
    });
    const res = await search('radioactive');
    expect(res.statusCode).toBe(200);
    expect(res.json()[0].title).toBe('radioactive #1');
  });

  test('quota error maps to 503', async () => {
    const { search } = await setup(failing('QUOTA_EXCEEDED'));
    const res = await search('daft');
    expect([res.statusCode, res.json()]).toEqual([503, { error: 'QUOTA_EXCEEDED' }]);
  });

  test('other upstream failures are 502', async () => {
    const { search } = await setup(failing('UPSTREAM'));
    const res = await search('daft');
    expect([res.statusCode, res.json()]).toEqual([502, { error: 'UPSTREAM' }]);
  });

  test('11th search in a minute → 429', async () => {
    const { code, search } = await setup();
    for (let i = 0; i < 10; i++) expect((await search('daft')).statusCode).toBe(200);
    const res = await search('daft');
    expect([res.statusCode, res.json()]).toEqual([429, { error: 'RATE_LIMITED' }]);
    built.store.findByCode(code)!.guests.set('other', { id: 'g', token: 'other', name: 'Bo' });
    expect((await search('daft', { 'x-party-code': code, 'x-token': 'other' })).statusCode).toBe(200);
    clock += 60_000;
    expect((await search('daft')).statusCode).toBe(200);
  });
});

describe('suggestions', () => {
  test('members get songs by the artist of a song in their party', async () => {
    const { code, headers } = await setup();
    const get = (item: string, h: Record<string, string> = headers) =>
      built.app.inject({ method: 'GET', url: `/api/suggestions?item=${item}`, headers: h });
    expect((await get('x', {})).statusCode).toBe(401);
    expect((await get('unknown')).statusCode).toBe(404);
    const party = built.store.findByCode(code)!;
    const added = addSong(party, await new FakeProvider().getVideo('dQw4w9WgXcQ'), { kind: 'host' }, 1000);
    const res = await get(added.id);
    expect(res.statusCode).toBe(200);
    expect(res.json()[0]).toMatchObject({ title: 'Fake hit #1' });
  });
});
