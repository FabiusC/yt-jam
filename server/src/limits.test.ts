import type { AddressInfo } from 'node:net';
import { io as connect, type Socket } from 'socket.io-client';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { EV } from '@yt-jam/shared';
import { buildApp } from './app.js';
import { addSong } from './party/party.js';
import { CachedProvider } from './search/cache.js';
import { FakeProvider } from './search/fake.js';
import { SearchError, type SearchProvider } from './search/types.js';

let built: Awaited<ReturnType<typeof buildApp>>;
const sockets: Socket[] = [];
afterEach(async () => {
  for (const s of sockets.splice(0)) s.disconnect();
  await built?.app.close();
});

const create = () => built.app.inject({ method: 'POST', url: '/api/parties' });
const vid = (n: number) => `video${n}`.padEnd(11, 'x');

async function joined(provider: SearchProvider = new FakeProvider()) {
  built = await buildApp({ provider, now: () => 1000 });
  await built.app.listen({ port: 0, host: '127.0.0.1' });
  const { code } = (await create()).json() as { code: string };
  const s = connect(`http://127.0.0.1:${(built.app.server.address() as AddressInfo).port}`, { transports: ['websocket'], forceNew: true });
  sockets.push(s);
  await new Promise<void>((r) => s.once('connect', () => r()));
  const send = (ev: string, p?: unknown) => s.timeout(2000).emitWithAck(ev, p) as Promise<{ ok: boolean; error?: string }>;
  const join = (name = 'Ana') => send(EV.join, { code, name });
  return { party: built.store.findByCode(code)!, send, join };
}

describe('abuse limits', () => {
  test('11th party from one address in 10 minutes is refused', async () => {
    built = await buildApp({ provider: new FakeProvider(), now: () => 1000 });
    for (let i = 0; i < 10; i++) expect((await create()).statusCode).toBe(200);
    const res = await create();
    expect([res.statusCode, res.json()]).toEqual([429, { error: 'RATE_LIMITED' }]);
  });

  test('searching is limited per address across parties', async () => {
    built = await buildApp({ provider: new FakeProvider(), now: () => 1000 });
    const codes: number[] = [];
    for (let p = 0; p < 4; p++) {
      const { code, hostToken } = (await create()).json() as { code: string; hostToken: string };
      for (let i = 0; i < 8; i++) {
        const res = await built.app.inject({ url: '/api/search?q=a', headers: { 'x-party-code': code, 'x-token': hostToken } });
        codes.push(res.statusCode);
      }
    }
    expect(codes.filter((c) => c === 200)).toHaveLength(30);
    expect(codes.at(-1)).toBe(429);
  });

  test('repeated unplayable ids get rate limited, real adds never do', async () => {
    const fake = new FakeProvider();
    const { send, join } = await joined({
      search: (q) => fake.search(q),
      getVideo: async (id) => {
        if (id.startsWith('bad')) throw new SearchError('VIDEO_UNAVAILABLE');
        return fake.getVideo(id);
      },
    });
    await join();
    for (let i = 0; i < 40; i++) expect((await send(EV.playNext, { videoId: vid(i) })).ok).toBe(true);
    const bad = (i: number) => send(EV.add, { videoId: `bad${i}`.padEnd(11, 'x') });
    for (let i = 0; i < 20; i++) expect((await bad(i)).error).toBe('VIDEO_UNAVAILABLE');
    expect((await bad(99)).error).toBe('RATE_LIMITED');
  });

  test('queue stops at 500 songs', async () => {
    const { party, send, join } = await joined();
    for (let i = 0; i < 501; i++) addSong(party, await new FakeProvider().getVideo(vid(1)), { kind: 'host' }, 1000);
    await join();
    expect((await send(EV.add, { videoId: vid(2) })).error).toBe('QUEUE_FULL');
    expect(party.queue).toHaveLength(500);
  });

  test('201st guest is refused', async () => {
    const { party, join } = await joined();
    for (let i = 0; i < 200; i++) party.guests.set(`t${i}`, { id: `g${i}`, token: `t${i}`, name: 'x' });
    expect((await join()).error).toBe('PARTY_FULL');
  });

  test('an unavailable video is remembered for 10 minutes', async () => {
    let t = 0;
    const getVideo = vi.fn(async (): Promise<never> => { throw new SearchError('VIDEO_UNAVAILABLE'); });
    const cached = new CachedProvider({ search: async () => [], getVideo }, 3600_000, () => t);
    await expect(cached.getVideo(vid(1))).rejects.toThrow();
    await expect(cached.getVideo(vid(1))).rejects.toThrow();
    expect(getVideo).toHaveBeenCalledTimes(1);
    t = 600_001;
    await expect(cached.getVideo(vid(1))).rejects.toThrow();
    expect(getVideo).toHaveBeenCalledTimes(2);
  });
});
