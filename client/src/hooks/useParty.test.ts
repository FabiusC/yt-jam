// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { EV, type PartyState } from '@yt-jam/shared';
import { applyState, useParty } from './useParty';

const fake = vi.hoisted(() => {
  const handlers = new Map<string, Set<(arg?: unknown) => void>>();
  return {
    handlers,
    fire(ev: string, arg?: unknown) { handlers.get(ev)?.forEach((cb) => cb(arg)); },
    socket: {
      connected: true,
      on(ev: string, cb: (arg?: unknown) => void) {
        if (!handlers.has(ev)) handlers.set(ev, new Set());
        handlers.get(ev)!.add(cb);
      },
      off(ev: string, cb: (arg?: unknown) => void) { handlers.get(ev)?.delete(cb); },
      connect: vi.fn(),
      disconnect: vi.fn(),
    },
  };
});
vi.mock('../lib/socket', () => ({ socket: fake.socket, emitAck: vi.fn() }));

const state = (version: number): PartyState => ({
  code: 'ABCDEF', version, serverNow: 0, nowPlaying: null,
  playback: { state: 'idle', positionSec: 0, updatedAt: 0 }, queue: [], history: [],
});

beforeEach(() => { fake.handlers.clear(); fake.socket.connected = true; });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('applyState', () => {
  test('applyState ignores stale version', () => {
    const current = state(5);
    expect(applyState(current, state(4))).toBe(current);
    expect(applyState(current, state(5))).toBe(current);
    expect(applyState(current, state(6)).version).toBe(6);
  });

  test('applyState accepts first state when current is null', () => {
    const next = state(0);
    expect(applyState(null, next)).toBe(next);
  });
});

describe('useParty', () => {
  test('rejoins on mount and on reconnect, applies pushed state and ended', async () => {
    const rejoin = vi.fn().mockResolvedValue({ ok: true, state: state(1) });
    const { result } = renderHook(() => useParty(rejoin));
    await act(async () => {});
    expect(rejoin).toHaveBeenCalledTimes(1);
    expect(result.current.state?.version).toBe(1);

    await act(async () => fake.fire('disconnect'));
    expect(result.current.connected).toBe(false);
    await act(async () => fake.fire('connect'));
    expect(rejoin).toHaveBeenCalledTimes(2);
    expect(result.current.connected).toBe(true);

    await act(async () => fake.fire(EV.state, state(3)));
    expect(result.current.state?.version).toBe(3);
    await act(async () => fake.fire(EV.partyEnded));
    expect(result.current.ended).toBe(true);
    await act(async () => fake.fire('connect'));
    expect(rejoin).toHaveBeenCalledTimes(2);
  });

  test('waits for the connection before the first rejoin', async () => {
    fake.socket.connected = false;
    const rejoin = vi.fn().mockResolvedValue({ ok: true, state: state(1) });
    renderHook(() => useParty(rejoin));
    await act(async () => {});
    expect(rejoin).not.toHaveBeenCalled();
    expect(fake.socket.connect).toHaveBeenCalled();
  });

  test('retries a rejoin that timed out', async () => {
    vi.useFakeTimers();
    const rejoin = vi.fn()
      .mockResolvedValueOnce({ ok: false, error: 'INVALID' })
      .mockResolvedValue({ ok: true, state: state(2) });
    const { result } = renderHook(() => useParty(rejoin));
    await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
    expect(rejoin).toHaveBeenCalledTimes(2);
    expect(result.current.state?.version).toBe(2);
  });

  test('tries again later when rate limited', async () => {
    vi.useFakeTimers();
    const rejoin = vi.fn()
      .mockResolvedValueOnce({ ok: false, error: 'RATE_LIMITED' })
      .mockResolvedValue({ ok: true, state: state(2) });
    renderHook(() => useParty(rejoin));
    await act(async () => { await vi.advanceTimersByTimeAsync(14000); });
    expect(rejoin).toHaveBeenCalledTimes(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(rejoin).toHaveBeenCalledTimes(2);
  });
});
