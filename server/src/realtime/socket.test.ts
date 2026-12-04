import type { AddressInfo } from 'node:net';
import { io as connect, type Socket } from 'socket.io-client';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { EV, type Ack, type PartyState } from '@yt-jam/shared';
import { buildApp } from '../app.js';
import { FakeProvider } from '../search/fake.js';
import { SearchError, type SearchProvider } from '../search/types.js';

type Built = Awaited<ReturnType<typeof buildApp>>;
type Joined = { guestId: string; guestToken: string; name: string; state: PartyState };

const vid = (n: number) => `video${n}`.padEnd(11, 'x');

let built: Built;
let url: string;
let clock: number;
let sockets: Socket[];
let received: PartyState[];

async function start(provider: SearchProvider = new FakeProvider()) {
  built = await buildApp({ provider, now: () => clock });
  await built.app.listen({ port: 0, host: '127.0.0.1' });
  url = `http://127.0.0.1:${(built.app.server.address() as AddressInfo).port}`;
}

beforeEach(() => {
  clock = 1_000_000;
  sockets = [];
  received = [];
});

afterEach(async () => {
  for (const s of sockets) s.disconnect();
  await built.app.close();
  delete process.env.TRUST_PROXY;
});

async function client(headers?: Record<string, string>): Promise<Socket> {
  const s = connect(url, { transports: ['websocket'], forceNew: true, extraHeaders: headers });
  sockets.push(s);
  s.on(EV.state, (st: PartyState) => received.push(st));
  await new Promise<void>((resolve, reject) => {
    s.once('connect', () => resolve());
    s.once('connect_error', reject);
  });
  return s;
}

function emitAck<T = {}>(s: Socket, ev: string, payload?: unknown): Promise<Ack<T>> {
  return s.timeout(2000).emitWithAck(ev, payload) as Promise<Ack<T>>;
}

function ok<T>(ack: Ack<T>): T {
  if (!ack.ok) throw new Error(`ack failed: ${ack.error}`);
  return ack;
}

function nextState(s: Socket, match: (st: PartyState) => boolean = () => true, ms = 1000): Promise<PartyState> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('no state in time')), ms);
    const on = (st: PartyState) => {
      if (!match(st)) return;
      clearTimeout(timer);
      s.off(EV.state, on);
      resolve(st);
    };
    s.on(EV.state, on);
  });
}

/** The payload naming whatever the latest broadcast says is playing. */
const current = () => ({ itemId: received.at(-1)?.nowPlaying?.id ?? 'none' });

async function createParty(): Promise<{ code: string; hostToken: string }> {
  const res = await fetch(`${url}/api/parties`, { method: 'POST' });
  return (await res.json()) as { code: string; hostToken: string };
}

async function setup() {
  await start();
  const party = await createParty();
  const host = await client();
  ok(await emitAck(host, EV.hostJoin, { code: party.code, hostToken: party.hostToken }));
  return { party, host };
}

async function guest(code: string, name = 'Ana', guestToken?: string) {
  const socket = await client();
  const joined = ok(await emitAck<Joined>(socket, EV.join, { code, name, guestToken }));
  return { socket, ...joined };
}

describe('socket commands', () => {
  test('guest add reaches host within 1s', async () => {
    const { party, host } = await setup();
    const g = await guest(party.code);
    const seen = nextState(host, (s) => s.nowPlaying?.videoId === vid(1));
    ok(await emitAck(g.socket, EV.add, { videoId: vid(1) }));
    expect((await seen).nowPlaying?.addedByName).toBe('Ana');
  });

  test('guest rejoin with token keeps identity', async () => {
    const { party } = await setup();
    const first = await guest(party.code, 'Ana');
    ok(await emitAck(first.socket, EV.add, { videoId: vid(1) }));
    ok(await emitAck(first.socket, EV.add, { videoId: vid(2) }));
    first.socket.disconnect();
    const again = await guest(party.code, 'Anita', first.guestToken);
    expect(again.guestId).toBe(first.guestId);
    expect(again.guestToken).toBe(first.guestToken);
    expect(again.name).toBe('Anita');
    ok(await emitAck(again.socket, EV.remove, { itemId: again.state.queue[0].id }));
  });

  test('unknown guest token creates a new guest', async () => {
    const { party } = await setup();
    const g = await guest(party.code, 'Ana', 'made-up');
    expect(g.guestToken).not.toBe('made-up');
  });

  test('host rejoin', async () => {
    const { party, host } = await setup();
    ok(await emitAck(host, EV.add, { videoId: vid(1) }));
    host.disconnect();
    const again = await client();
    const joined = ok(await emitAck<{ state: PartyState }>(again, EV.hostJoin, party));
    expect(joined.state.nowPlaying?.videoId).toBe(vid(1));
    ok(await emitAck(again, EV.skip, { itemId: joined.state.nowPlaying!.id }));
  });

  test('wrong host token is FORBIDDEN', async () => {
    const { party } = await setup();
    const s = await client();
    expect(await emitAck(s, EV.hostJoin, { code: party.code, hostToken: 'nope' }))
      .toEqual({ ok: false, error: 'FORBIDDEN' });
  });

  test('commands before join are FORBIDDEN', async () => {
    await setup();
    const s = await client();
    for (const ev of [EV.add, EV.playNext, EV.move, EV.remove, EV.skip, EV.endParty]) {
      expect(await emitAck(s, ev, { videoId: vid(1), itemId: 'a', toIndex: 0 }))
        .toEqual({ ok: false, error: 'FORBIDDEN' });
    }
  });

  test('guests can skip, go back and replay; a double skip removes only one song', async () => {
    const { party, host } = await setup();
    const g = await guest(party.code);
    for (const n of [1, 2, 3]) ok(await emitAck(host, EV.add, { videoId: vid(n) }));
    const current = () => built.store.findByCode(party.code)!.nowPlaying!;
    const first = current().id;
    ok(await emitAck(g.socket, EV.skip, { itemId: first }));
    expect(await emitAck(g.socket, EV.skip, { itemId: first })).toEqual({ ok: false, error: 'NOT_FOUND' });
    expect(current().videoId).toBe(vid(2));
    ok(await emitAck(g.socket, EV.restart, { itemId: current().id }));
    ok(await emitAck(g.socket, EV.previous, { itemId: current().id }));
    expect(current().videoId).toBe(vid(1));
    ok(await emitAck(g.socket, EV.skip, { itemId: current().id }));
    const played = built.store.findByCode(party.code)!.history[0];
    ok(await emitAck(g.socket, EV.replay, { itemId: played.id }));
    expect(built.store.findByCode(party.code)!.queue[0].videoId).toBe(played.videoId);
  });

  test('guest cannot use host commands', async () => {
    const { party, host } = await setup();
    const g = await guest(party.code);
    ok(await emitAck(host, EV.add, { videoId: vid(1) }));
    const itemId = g.state.nowPlaying?.id ?? 'x';
    for (const [ev, payload] of [
      [EV.trackEnded, { itemId }], [EV.trackError, { itemId, code: 150 }],
      [EV.playback, { state: 'paused', positionSec: 1 }], [EV.rotateCode, {}], [EV.endParty, {}],
    ] as const) {
      expect(await emitAck(g.socket, ev, payload)).toEqual({ ok: false, error: 'FORBIDDEN' });
    }
  });

  test('invalid payload is INVALID and a missing ack does not crash', async () => {
    const { host } = await setup();
    expect(await emitAck(host, EV.add, { videoId: 'short' })).toEqual({ ok: false, error: 'INVALID' });
    expect(await emitAck(host, EV.move, null)).toEqual({ ok: false, error: 'INVALID' });
    host.emit(EV.add, { videoId: vid(1) });
    host.emit(EV.skip);
    ok(await emitAck(host, EV.add, { videoId: vid(2) }));
  });

  test('host track lifecycle: playback, trackEnded, trackError, skip', async () => {
    const { host } = await setup();
    for (const n of [1, 2, 3]) ok(await emitAck(host, EV.add, { videoId: vid(n) }));
    const paused = nextState(host, (s) => s.playback.state === 'paused');
    ok(await emitAck(host, EV.playback, { state: 'paused', positionSec: 12 }));
    const first = (await paused).nowPlaying!.id;
    const second = nextState(host, (s) => s.nowPlaying?.videoId === vid(2));
    ok(await emitAck(host, EV.trackEnded, { itemId: first }));
    const secondId = (await second).nowPlaying!.id;
    expect(await emitAck(host, EV.trackEnded, { itemId: first })).toEqual({ ok: false, error: 'NOT_FOUND' });
    const third = nextState(host, (s) => s.nowPlaying?.videoId === vid(3));
    ok(await emitAck(host, EV.trackError, { itemId: secondId, code: 150 }));
    expect((await third).history[0]).toMatchObject({ id: secondId, failed: true });
    const idle = nextState(host, (s) => s.nowPlaying === null);
    ok(await emitAck(host, EV.skip, current()));
    expect((await idle).playback.state).toBe('idle');
    expect(await emitAck(host, EV.skip, current())).toEqual({ ok: false, error: 'NOT_FOUND' });
  });

  test('unresolvable video is VIDEO_UNAVAILABLE', async () => {
    await start({
      search: async () => [],
      getVideo: async () => { throw new SearchError('UPSTREAM'); },
    });
    const party = await createParty();
    const g = await guest(party.code);
    expect(await emitAck(g.socket, EV.add, { videoId: vid(1) })).toEqual({ ok: false, error: 'VIDEO_UNAVAILABLE' });
    expect(await emitAck(g.socket, EV.playNext, { videoId: vid(1) })).toEqual({ ok: false, error: 'VIDEO_UNAVAILABLE' });
  });

  test('party ended while a video is resolving is PARTY_NOT_FOUND', async () => {
    let release!: () => void;
    let started!: () => void;
    const resolving = new Promise<void>((r) => (started = r));
    const gate = new Promise<void>((r) => (release = r));
    await start({
      search: async () => [],
      getVideo: async (id) => { started(); await gate; return new FakeProvider().getVideo(id); },
    });
    const party = await createParty();
    const host = await client();
    ok(await emitAck(host, EV.hostJoin, party));
    const g = await guest(party.code);
    const pending = emitAck(g.socket, EV.add, { videoId: vid(1) });
    await resolving;
    ok(await emitAck(host, EV.endParty));
    release();
    expect(await pending).toEqual({ ok: false, error: 'PARTY_NOT_FOUND' });
  });

  test('wrong code', async () => {
    await setup();
    const s = await client();
    expect(await emitAck(s, EV.join, { code: '000000', name: 'x' })).toEqual({ ok: false, error: 'PARTY_NOT_FOUND' });
  });

  test('rotated code', async () => {
    const { party, host } = await setup();
    const g = await guest(party.code);
    const rotated = nextState(g.socket, (s) => s.code !== party.code);
    const { code } = ok(await emitAck<{ code: string }>(host, EV.rotateCode));
    expect((await rotated).code).toBe(code);
    expect((await rotated).version).toBeGreaterThan(g.state.version);
    const late = await client();
    expect(await emitAck(late, EV.join, { code: party.code, name: 'x' }))
      .toEqual({ ok: false, error: 'PARTY_NOT_FOUND' });
    const stillThere = nextState(g.socket, (s) => s.nowPlaying?.videoId === vid(1));
    ok(await emitAck(host, EV.add, { videoId: vid(1) }));
    await stillThere;
  });

  test('endParty notifies the room and closes the party', async () => {
    const { party, host } = await setup();
    const g = await guest(party.code);
    const ended = new Promise((r) => g.socket.once(EV.partyEnded, r));
    ok(await emitAck(host, EV.endParty));
    await ended;
    expect(await emitAck(g.socket, EV.add, { videoId: vid(1) })).toEqual({ ok: false, error: 'PARTY_NOT_FOUND' });
    expect(built.store.findByCode(party.code)).toBeUndefined();
  });

  test('switching parties leaves the previous room', async () => {
    const { party, host } = await setup();
    const other = await createParty();
    const g = await guest(party.code);
    ok(await emitAck(g.socket, EV.join, { code: other.code, name: 'Ana' }));
    received = [];
    let leaked = false;
    g.socket.on(EV.state, () => (leaked = true));
    ok(await emitAck(host, EV.add, { videoId: vid(1) }));
    await emitAck(g.socket, EV.skip);
    expect(leaked).toBe(false);
  });

  test('concurrent move+remove', async () => {
    const { party, host } = await setup();
    for (const n of [0, 1, 2, 3]) ok(await emitAck(host, EV.add, { videoId: vid(n) }));
    const a = await guest(party.code, 'A');
    const b = await guest(party.code, 'B');
    ok(await emitAck(a.socket, EV.add, { videoId: vid(4) }));
    const queue = built.store.findByCode(party.code)!.queue;
    const x = queue[queue.length - 1].id;
    const others = queue.slice(0, -1).map((i) => i.id);
    const removing = emitAck(a.socket, EV.remove, { itemId: x });
    const moving = emitAck(b.socket, EV.move, { itemId: x, toIndex: 0 });
    const results = await Promise.all([removing, moving]);
    const finalQueue = built.store.findByCode(party.code)!.queue.map((i) => i.id);
    expect(finalQueue).toEqual(others);
    // Whichever command arrives first, the remove succeeds; a move can only win if it lands before it.
    expect(results[0].ok).toBe(true);
    if (!results[1].ok) expect(results[1].error).toBe('NOT_FOUND');
  });

  test('move after remove on the same item is NOT_FOUND', async () => {
    const { party, host } = await setup();
    for (const n of [0, 1, 2]) ok(await emitAck(host, EV.add, { videoId: vid(n) }));
    const g = await guest(party.code);
    const x = g.state.queue[1].id;
    const removing = emitAck(host, EV.remove, { itemId: x });
    ok(await removing);
    expect(await emitAck(g.socket, EV.move, { itemId: x, toIndex: 0 })).toEqual({ ok: false, error: 'NOT_FOUND' });
  });

  test('broadcast never leaks tokens', async () => {
    const { party, host } = await setup();
    const g = await guest(party.code);
    ok(await emitAck(g.socket, EV.add, { videoId: vid(1) }));
    ok(await emitAck(g.socket, EV.add, { videoId: vid(2) }));
    ok(await emitAck(host, EV.skip, current()));
    await new Promise((r) => setTimeout(r, 50));
    expect(received.length).toBeGreaterThan(0);
    for (const st of [...received, g.state]) {
      const json = JSON.stringify(st);
      expect(json).not.toContain(party.hostToken);
      expect(json).not.toContain(g.guestToken);
    }
  });
});

describe('join rate limiting', () => {
  const bad = { code: '000000', name: 'x' };

  test('successful joins are never counted', async () => {
    const { party } = await setup();
    const s = await client();
    for (let i = 0; i < 25; i++) ok(await emitAck(s, EV.join, { code: party.code, name: 'x' }));
  });

  test('10 failed attempts block the IP for a minute', async () => {
    const { party } = await setup();
    const s = await client();
    for (let i = 0; i < 5; i++) {
      expect(await emitAck(s, EV.join, bad)).toEqual({ ok: false, error: 'PARTY_NOT_FOUND' });
      expect(await emitAck(s, EV.hostJoin, { code: party.code, hostToken: 'guess' }))
        .toEqual({ ok: false, error: 'FORBIDDEN' });
    }
    expect(await emitAck(s, EV.join, bad)).toEqual({ ok: false, error: 'RATE_LIMITED' });
    expect(await emitAck(s, EV.join, { code: party.code, name: 'x' })).toEqual({ ok: false, error: 'RATE_LIMITED' });
    expect(await emitAck(s, EV.hostJoin, party)).toEqual({ ok: false, error: 'RATE_LIMITED' });
    clock += 60_001;
    ok(await emitAck(s, EV.join, { code: party.code, name: 'x' }));
  });

  test('x-forwarded-for is ignored by default', async () => {
    await setup();
    for (let i = 0; i < 10; i++) {
      await emitAck(await client({ 'x-forwarded-for': `10.0.0.${i}` }), EV.join, bad);
    }
    expect(await emitAck(await client({ 'x-forwarded-for': '10.0.0.99' }), EV.join, bad))
      .toEqual({ ok: false, error: 'RATE_LIMITED' });
  });

  test('with TRUST_PROXY=1 the last x-forwarded-for hop is the key', async () => {
    process.env.TRUST_PROXY = '1';
    await setup();
    const s = await client({ 'x-forwarded-for': '1.1.1.1, 10.0.0.1' });
    for (let i = 0; i < 10; i++) await emitAck(s, EV.join, bad);
    // a spoofed first hop does not escape the limit
    expect(await emitAck(await client({ 'x-forwarded-for': '2.2.2.2, 10.0.0.1' }), EV.join, bad))
      .toEqual({ ok: false, error: 'RATE_LIMITED' });
    expect(await emitAck(await client({ 'x-forwarded-for': '1.1.1.1, 10.0.0.2' }), EV.join, bad))
      .toEqual({ ok: false, error: 'PARTY_NOT_FOUND' });
  });
});
