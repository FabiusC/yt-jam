import { describe, expect, test } from 'vitest';
import type { VideoInfo } from '@yt-jam/shared';
import { addSong, advance, previous, replay, restart, type Party } from './party.js';
import { PartyStore } from './store.js';

const vid = (n: number): VideoInfo => ({ videoId: `video${n}`.padEnd(11, 'x'), title: `Song ${n}`, channel: 'c', durationSec: 100, thumbnail: '' });
const host = { kind: 'host' } as const;
const beto = { kind: 'guest', guest: { id: 'g2', token: 't', name: 'Beto' } } as const;
function party(...n: number[]): Party {
  const p = new PartyStore().create(0);
  for (const i of n) addSong(p, vid(i), host, 0);
  return p;
}
const titles = (p: Party) => [p.nowPlaying?.title, ...p.queue.map((i) => i.title)];

describe('restart / previous / replay', () => {
  test('restart starts the current song over; a second tap on the old id does nothing', () => {
    const p = party(1, 2);
    p.playback = { state: 'paused', positionSec: 60, updatedAt: 0 };
    const id = p.nowPlaying!.id;
    expect(restart(p, id, 5)).toEqual({ ok: true });
    expect(p.nowPlaying!.id).not.toBe(id);
    expect(p.playback).toEqual({ state: 'playing', positionSec: 0, updatedAt: 5 });
    expect(restart(p, id, 6)).toEqual({ ok: false, error: 'NOT_FOUND' });
    expect(titles(p)).toEqual(['Song 1', 'Song 2']);
  });

  test('previous brings back the last song and keeps the interrupted one next', () => {
    const p = party(1, 2, 3);
    advance(p, p.nowPlaying!.id, 1);
    const current = p.nowPlaying!.id;
    expect(previous(p, current, 2)).toEqual({ ok: true });
    expect(titles(p)).toEqual(['Song 1', 'Song 2', 'Song 3']);
    expect(p.history).toHaveLength(0);
    expect(previous(p, current, 3)).toEqual({ ok: false, error: 'NOT_FOUND' });
  });

  test('previous passes over songs that could not play, and fails with nothing to go back to', () => {
    const p = party(1, 2, 3);
    expect(previous(p, p.nowPlaying!.id, 1)).toEqual({ ok: false, error: 'NOT_FOUND' });
    advance(p, p.nowPlaying!.id, 1);
    advance(p, p.nowPlaying!.id, 2, { failed: true });
    previous(p, p.nowPlaying!.id, 3);
    expect(titles(p)).toEqual(['Song 1', 'Song 3']);
  });

  test('previous works after the queue has run out', () => {
    const p = party(1);
    advance(p, p.nowPlaying!.id, 1);
    expect(previous(p, null, 2)).toEqual({ ok: true });
    expect(titles(p)).toEqual(['Song 1']);
    expect(p.playback.state).toBe('playing');
  });

  test('replay puts a played song next, credited to whoever asked, and keeps the history', () => {
    const p = party(1, 2, 3);
    advance(p, p.nowPlaying!.id, 1);
    expect(replay(p, p.history[0].id, beto, 2)).toEqual({ ok: true });
    expect(titles(p)).toEqual(['Song 2', 'Song 1', 'Song 3']);
    expect(p.queue[0].addedByName).toBe('Beto');
    expect(p.history.map((i) => i.title)).toEqual(['Song 1']);
    expect(replay(p, 'nope', beto, 3)).toEqual({ ok: false, error: 'NOT_FOUND' });
  });
});
