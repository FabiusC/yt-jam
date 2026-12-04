import { randomUUID } from 'node:crypto';
import type { ErrorCode, PartyState, PlaybackState, QueueItem, VideoInfo } from '@yt-jam/shared';

export interface Guest { id: string; token: string; name: string }
export type Actor = { kind: 'host' } | { kind: 'guest'; guest: Guest };

export interface Party {
  id: string;
  code: string;
  hostToken: string;
  createdAt: number;
  lastActivity: number;
  version: number;
  nowPlaying: QueueItem | null;
  playback: PlaybackState;
  queue: QueueItem[];
  history: QueueItem[];
  guests: Map<string /* token */, Guest>;
}

export type OpResult = { ok: true } | { ok: false; error: ErrorCode };

const HISTORY_LIMIT = 200;

function touch(p: Party, now: number): void {
  p.version += 1;
  p.lastActivity = now;
}

function makeItem(v: VideoInfo, actor: Actor, now: number): QueueItem {
  return {
    videoId: v.videoId,
    title: v.title,
    channel: v.channel,
    durationSec: v.durationSec,
    thumbnail: v.thumbnail,
    kind: v.kind,
    id: randomUUID(),
    addedById: actor.kind === 'host' ? 'host' : actor.guest.id,
    addedByName: actor.kind === 'host' ? 'Host' : actor.guest.name,
    addedAt: now,
  };
}

function start(p: Party, item: QueueItem | null, now: number): void {
  p.nowPlaying = item;
  p.playback = { state: item ? 'playing' : 'idle', positionSec: 0, updatedAt: now };
}

function insert(p: Party, v: VideoInfo, actor: Actor, now: number, where: 'end' | 'front'): QueueItem {
  const item = makeItem(v, actor, now);
  if (!p.nowPlaying) start(p, item, now);
  else if (where === 'end') p.queue.push(item);
  else p.queue.unshift(item);
  touch(p, now);
  return item;
}

export function addSong(p: Party, v: VideoInfo, actor: Actor, now: number): QueueItem {
  return insert(p, v, actor, now, 'end');
}

export function playNext(p: Party, v: VideoInfo, actor: Actor, now: number): QueueItem {
  return insert(p, v, actor, now, 'front');
}

export function moveItem(p: Party, itemId: string, toIndex: number, now: number): OpResult {
  const from = p.queue.findIndex((i) => i.id === itemId);
  if (from < 0) return { ok: false, error: 'NOT_FOUND' };
  const to = Math.max(0, Math.min(toIndex, p.queue.length - 1));
  const [item] = p.queue.splice(from, 1);
  p.queue.splice(to, 0, item);
  touch(p, now);
  return { ok: true };
}

export function removeItem(p: Party, itemId: string, actor: Actor, now: number): OpResult {
  const index = p.queue.findIndex((i) => i.id === itemId);
  if (index < 0) return { ok: false, error: 'NOT_FOUND' };
  if (actor.kind === 'guest' && p.queue[index].addedById !== actor.guest.id) {
    return { ok: false, error: 'FORBIDDEN' };
  }
  p.queue.splice(index, 1);
  touch(p, now);
  return { ok: true };
}

export function advance(p: Party, endedItemId: string, now: number, opts: { failed?: boolean } = {}): OpResult {
  const ended = p.nowPlaying;
  if (!ended || ended.id !== endedItemId) return { ok: false, error: 'NOT_FOUND' };
  p.history.unshift(opts.failed ? { ...ended, failed: true } : ended);
  p.history.length = Math.min(p.history.length, HISTORY_LIMIT);
  start(p, p.queue.shift() ?? null, now);
  touch(p, now);
  return { ok: true };
}

/** Starts the current song from the top. It gets a new id, so the player reloads and stale commands miss. */
export function restart(p: Party, itemId: string, now: number): OpResult {
  if (p.nowPlaying?.id !== itemId) return { ok: false, error: 'NOT_FOUND' };
  start(p, { ...p.nowPlaying, id: randomUUID() }, now);
  touch(p, now);
  return { ok: true };
}

/** Goes back to the last song that played; the interrupted one is up next. */
export function previous(p: Party, currentId: string | null, now: number): OpResult {
  const index = p.history.findIndex((i) => !i.failed);
  if ((p.nowPlaying?.id ?? null) !== currentId || index < 0) return { ok: false, error: 'NOT_FOUND' };
  const [item] = p.history.splice(index, 1);
  if (p.nowPlaying) p.queue.unshift(p.nowPlaying);
  start(p, { ...item, id: randomUUID() }, now);
  touch(p, now);
  return { ok: true };
}

/** Queues a played song to be next. */
export function replay(p: Party, historyId: string, actor: Actor, now: number): OpResult {
  const item = p.history.find((i) => i.id === historyId);
  if (!item) return { ok: false, error: 'NOT_FOUND' };
  playNext(p, item, actor, now);
  return { ok: true };
}

/** Ignored while idle: a late report from the host must not revive an empty player. */
export function setPlayback(p: Party, state: 'playing' | 'paused', positionSec: number, now: number): void {
  if (!p.nowPlaying) return;
  p.playback = { state, positionSec, updatedAt: now };
  touch(p, now);
}

export function toState(p: Party, now: number): PartyState {
  return {
    code: p.code,
    version: p.version,
    serverNow: now,
    nowPlaying: p.nowPlaying,
    playback: p.playback,
    queue: p.queue,
    history: p.history,
  };
}
