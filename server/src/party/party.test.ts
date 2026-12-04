import { PartyStore } from './store.js';
import { describe, expect, test } from 'vitest';
import type { VideoInfo } from '@yt-jam/shared';
import { addSong, advance, moveItem, playNext, removeItem, setPlayback, toState, type Actor, type Guest, type Party } from './party.js';

const host: Actor = { kind: 'host' };
const ana: Guest = { id: 'g-ana', token: 'ana-secret-token', name: 'Ana' };
const bo: Guest = { id: 'g-bo', token: 'bo-secret-token', name: 'Bo' };
const asGuest = (guest: Guest): Actor => ({ kind: 'guest', guest });

function mkParty(): Party {
  return {
    id: 'p1', code: 'ABCDEF', hostToken: 'host-secret-token', createdAt: 0, lastActivity: 0, version: 0,
    nowPlaying: null, playback: { state: 'idle', positionSec: 0, updatedAt: 0 },
    queue: [], history: [], guests: new Map([[ana.token, ana], [bo.token, bo]]),
  };
}
function vid(n: number): VideoInfo {
  return { videoId: `v${n}`.padEnd(11, 'x'), title: `Song ${n}`, channel: 'C', durationSec: 100, thumbnail: 't' };
}
const ids = (p: Party) => p.queue.map((i) => i.videoId);

describe('party operations', () => {
  test('add while idle starts playback', () => {
    const p = mkParty();
    addSong(p, vid(1), host, 5);
    expect(p.nowPlaying?.videoId).toBe(vid(1).videoId);
    expect(p.queue.length).toBe(0);
    expect(p.playback).toEqual({ state: 'playing', positionSec: 0, updatedAt: 5 });
    expect(p.version).toBe(1);
    expect(p.lastActivity).toBe(5);
  });

  test('playNext while idle starts playback', () => {
    const p = mkParty();
    playNext(p, vid(1), host, 5);
    expect(p.nowPlaying?.videoId).toBe(vid(1).videoId);
    expect(p.playback.state).toBe('playing');
  });

  test('add appends, playNext inserts at front', () => {
    const p = mkParty();
    addSong(p, vid(0), host, 1);
    for (const n of [1, 2, 3]) addSong(p, vid(n), host, 1);
    playNext(p, vid(4), host, 2);
    expect(ids(p)).toEqual([4, 1, 2, 3].map((n) => vid(n).videoId));
  });

  test('items record who added them', () => {
    const p = mkParty();
    const h = addSong(p, vid(1), host, 1);
    const g = addSong(p, vid(2), asGuest(ana), 2);
    expect([h.addedById, h.addedByName]).toEqual(['host', 'Host']);
    expect([g.addedById, g.addedByName, g.addedAt]).toEqual(['g-ana', 'Ana', 2]);
    expect(h.id).not.toBe(g.id);
  });

  test('move clamps index', () => {
    const p = mkParty();
    addSong(p, vid(0), host, 1);
    const [a, b, c] = [1, 2, 3].map((n) => addSong(p, vid(n), host, 1));
    expect(moveItem(p, c.id, 99, 2)).toEqual({ ok: true });
    expect(p.queue.map((i) => i.id)).toEqual([a.id, b.id, c.id]);
    moveItem(p, c.id, 0, 3);
    expect(p.queue.map((i) => i.id)).toEqual([c.id, a.id, b.id]);
    moveItem(p, c.id, -5, 3);
    expect(p.queue.map((i) => i.id)).toEqual([c.id, a.id, b.id]);
  });

  test('move of item no longer in queue', () => {
    const p = mkParty();
    const now = addSong(p, vid(0), host, 1);
    addSong(p, vid(1), host, 1);
    const version = p.version;
    expect(moveItem(p, 'gone', 0, 2)).toEqual({ ok: false, error: 'NOT_FOUND' });
    expect(moveItem(p, now.id, 0, 2)).toEqual({ ok: false, error: 'NOT_FOUND' });
    expect(p.version).toBe(version);
  });

  test("guest cannot remove others' songs", () => {
    const p = mkParty();
    addSong(p, vid(0), host, 1);
    const item = addSong(p, vid(1), asGuest(ana), 1);
    const version = p.version;
    expect(removeItem(p, item.id, asGuest(bo), 2)).toEqual({ ok: false, error: 'FORBIDDEN' });
    expect(p.version).toBe(version);
    expect(removeItem(p, item.id, host, 3)).toEqual({ ok: true });
    expect(p.queue).toEqual([]);
    expect(p.version).toBe(version + 1);
  });

  test('guest removes own song; now playing and missing items are NOT_FOUND', () => {
    const p = mkParty();
    const now = addSong(p, vid(0), asGuest(ana), 1);
    const item = addSong(p, vid(1), asGuest(ana), 1);
    expect(removeItem(p, now.id, asGuest(ana), 2)).toEqual({ ok: false, error: 'NOT_FOUND' });
    expect(removeItem(p, item.id, asGuest(ana), 2)).toEqual({ ok: true });
    expect(removeItem(p, item.id, asGuest(ana), 2)).toEqual({ ok: false, error: 'NOT_FOUND' });
  });

  test('advance is idempotent per itemId', () => {
    const p = mkParty();
    const first = addSong(p, vid(1), host, 1);
    const second = addSong(p, vid(2), host, 1);
    addSong(p, vid(3), host, 1);
    expect(advance(p, first.id, 2)).toEqual({ ok: true });
    const version = p.version;
    expect(advance(p, first.id, 3)).toEqual({ ok: false, error: 'NOT_FOUND' });
    expect(p.history.length).toBe(1);
    expect(p.nowPlaying?.id).toBe(second.id);
    expect(p.queue.length).toBe(1);
    expect(p.version).toBe(version);
    expect(p.playback).toEqual({ state: 'playing', positionSec: 0, updatedAt: 2 });
  });

  test('advance marks failed tracks in history', () => {
    const p = mkParty();
    const first = addSong(p, vid(1), host, 1);
    advance(p, first.id, 2, { failed: true });
    expect(p.history[0].failed).toBe(true);
  });

  test('advance on last item goes idle', () => {
    const p = mkParty();
    const only = addSong(p, vid(1), host, 1);
    setPlayback(p, 'playing', 42, 2);
    advance(p, only.id, 3);
    expect(p.nowPlaying).toBeNull();
    expect(p.playback).toEqual({ state: 'idle', positionSec: 0, updatedAt: 3 });
  });

  test('setPlayback records position and is ignored while idle', () => {
    const p = mkParty();
    setPlayback(p, 'playing', 10, 1);
    expect(p.playback.state).toBe('idle');
    expect(p.version).toBe(0);
    addSong(p, vid(1), host, 2);
    setPlayback(p, 'paused', 33, 4);
    expect(p.playback).toEqual({ state: 'paused', positionSec: 33, updatedAt: 4 });
    expect(p.version).toBe(2);
    expect(p.lastActivity).toBe(4);
  });

  test('history capped at 200', () => {
    const p = mkParty();
    for (let n = 0; n < 210; n++) addSong(p, vid(n), host, 1);
    while (p.nowPlaying) advance(p, p.nowPlaying.id, 2);
    expect(p.history.length).toBe(200);
    expect(p.history[0].videoId).toBe(vid(209).videoId);
  });

  test('toState never contains tokens', () => {
    const p = mkParty();
    addSong(p, vid(1), asGuest(ana), 1);
    addSong(p, vid(2), asGuest(bo), 1);
    const state = toState(p, 99);
    expect(state.serverNow).toBe(99);
    expect(state.code).toBe(p.code);
    const json = JSON.stringify(state);
    for (const secret of [p.hostToken, ana.token, bo.token]) expect(json).not.toContain(secret);
  });
});

test('a queued song remembers whether it is a video clip', () => {
  const p = new PartyStore().create(0);
  const item = addSong(p, { videoId: 'aaaaaaaaaaa', title: 't', channel: 'c', durationSec: 1, thumbnail: '', kind: 'video' }, { kind: 'host' }, 0);
  expect(item.kind).toBe('video');
});
