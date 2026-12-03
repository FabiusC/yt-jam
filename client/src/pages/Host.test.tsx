// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { EV, type PartyState } from '@yt-jam/shared';
import { storage } from '../lib/storage';
import { emitAck, fire, resetSocket } from '../test-socket';
import { item } from '../test-utils';
import Host from './Host';

const player = vi.hoisted(() => {
  const cbs: Record<string, (code?: number) => void> = {};
  return {
    cbs,
    load: vi.fn(), play: vi.fn(), pause: vi.fn(), getPositionSec: () => 7,
    on: (ev: string, cb: () => void) => { cbs[ev] = cb; },
  };
});
vi.mock('../player', () => ({ createPlayer: async () => player }));
vi.mock('../lib/socket', async () => await import('../test-socket'));

const state = (over: Partial<PartyState> = {}): PartyState => ({
  code: 'AAAAAA', version: 1, serverNow: 0, nowPlaying: item(1),
  playback: { state: 'playing', positionSec: 42, updatedAt: 0 }, queue: [item(2)], history: [], ...over,
});

function Path() { return <p data-testid="path">{useLocation().pathname}</p>; }
async function renderHost() {
  render(
    <MemoryRouter initialEntries={['/host/AAAAAA']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes><Route path="/host/:code" element={<><Host /><Path /></>} /></Routes>
    </MemoryRouter>,
  );
  await act(async () => {});
}
const start = () => act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Start party' })); });

beforeEach(() => {
  resetSocket();
  vi.clearAllMocks();
  emitAck.mockImplementation(async (ev: string) => (ev === EV.hostJoin ? { ok: true, state: state() } : { ok: true }));
});
afterEach(() => { cleanup(); localStorage.clear(); vi.useRealTimers(); });

describe('Host', () => {
  test('refuses a device without the host token', async () => {
    render(
      <MemoryRouter initialEntries={['/host/ZZZZZZ']} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <Routes><Route path="/host/:code" element={<Host />} /></Routes>
      </MemoryRouter>,
    );
    screen.getByText("This device isn't the host of party ZZZZZZ.");
    expect(emitAck).not.toHaveBeenCalled();
  });

  test('after Start party it resumes the song and reports the end', async () => {
    storage.setHost('AAAAAA', 'tok');
    await renderHost();
    expect(emitAck).toHaveBeenCalledWith(EV.hostJoin, { code: 'AAAAAA', hostToken: 'tok' });
    expect(player.load).not.toHaveBeenCalled();
    await start();
    expect(player.load).toHaveBeenCalledWith(item(1).videoId, 42);
    expect(screen.getByTestId('party-code').textContent).toBe('AAAAAA');
    await act(async () => player.cbs.playing());
    expect(emitAck).toHaveBeenCalledWith(EV.playback, { state: 'playing', positionSec: 7 });
    await act(async () => player.cbs.ended());
    expect(emitAck).toHaveBeenCalledWith(EV.trackEnded, { itemId: 'item1' });
    await act(async () => fire(EV.state, state({ version: 2, nowPlaying: item(2), queue: [] })));
    expect(player.load).toHaveBeenLastCalledWith(item(2).videoId, 0);
    await act(async () => player.cbs.error(150));
    expect(emitAck).toHaveBeenCalledWith(EV.trackError, { itemId: 'item2', code: 150 });
  });

  test('Start party loads the song inside the tap, so phones allow audio', async () => {
    storage.setHost('AAAAAA', 'tok');
    await renderHost();
    // body hears the click after React's handler, before any promise or deferred effect can run
    let loadsByEndOfTap = -1;
    const probe = () => { loadsByEndOfTap = player.load.mock.calls.length; };
    document.body.addEventListener('click', probe);
    await start();
    document.body.removeEventListener('click', probe);
    expect(loadsByEndOfTap).toBe(1);
  });

  test('hints to tap the video when playback never starts', async () => {
    vi.useFakeTimers();
    storage.setHost('AAAAAA', 'tok');
    await renderHost();
    await start();
    await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
    screen.getByText("If the music doesn't start, tap the video.");
    await act(async () => player.cbs.playing());
    expect(screen.queryByText("If the music doesn't start, tap the video.")).toBeNull();
  });

  test('resends a track end the server never answered', async () => {
    vi.useFakeTimers();
    storage.setHost('AAAAAA', 'tok');
    await renderHost();
    await start();
    emitAck.mockResolvedValueOnce({ ok: false, error: 'INVALID' });
    await act(async () => player.cbs.ended());
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    expect(emitAck.mock.calls.filter(([ev]) => ev === EV.trackEnded)).toHaveLength(2);
  });

  test('follows a rotated code', async () => {
    storage.setHost('AAAAAA', 'tok');
    await renderHost();
    await start();
    await act(async () => fire(EV.state, state({ version: 2, code: 'BBBBBB' })));
    expect(storage.getHost('BBBBBB')).toBe('tok');
    expect(screen.getByTestId('path').textContent).toBe('/host/BBBBBB');
    expect(screen.getByTestId('party-code').textContent).toBe('BBBBBB');
    expect(player.load).toHaveBeenCalledTimes(1);
    await act(async () => fire('connect'));
    expect(emitAck).toHaveBeenLastCalledWith(EV.hostJoin, { code: 'BBBBBB', hostToken: 'tok' });
  });

  test('asks before ending the party, then says it ended', async () => {
    storage.setHost('AAAAAA', 'tok');
    await renderHost();
    await start();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValue(true);
    const end = screen.getByRole('button', { name: 'End party' });
    await act(async () => { fireEvent.click(end); });
    expect(emitAck).not.toHaveBeenCalledWith(EV.endParty);
    await act(async () => { fireEvent.click(end); });
    expect(emitAck).toHaveBeenCalledWith(EV.endParty);
    await act(async () => fire(EV.partyEnded));
    screen.getByText('The party has ended.');
    confirm.mockRestore();
  });
});
