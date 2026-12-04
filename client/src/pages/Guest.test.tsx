// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { EV, type PartyState } from '@yt-jam/shared';
import { storage } from '../lib/storage';
import { emitAck, fire, resetSocket } from '../test-socket';
import { item } from '../test-utils';
import Guest from './Guest';

vi.mock('../lib/socket', async () => await import('../test-socket'));

const state = (over: Partial<PartyState> = {}): PartyState => ({
  code: 'AAAAAA', version: 1, serverNow: 0, nowPlaying: item(1),
  playback: { state: 'playing', positionSec: 0, updatedAt: 0 }, queue: [item(2, 'g1'), item(3, 'g2')], history: [], ...over,
});
const joined = { ok: true, guestId: 'g1', guestToken: 'tok', name: 'Ana', state: state() };

function Path() { return <p data-testid="path">{useLocation().pathname}</p>; }
async function renderGuest(path = '/j/AAAAAA') {
  render(
    <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes><Route path="/j/:code" element={<><Guest /><Path /></>} /></Routes>
    </MemoryRouter>,
  );
  await act(async () => {});
}
async function submitName(name: string) {
  fireEvent.change(screen.getByLabelText('Your name'), { target: { value: name } });
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Join the jam' })); });
}

beforeEach(() => { resetSocket(); emitAck.mockResolvedValue(joined); });
afterEach(() => { cleanup(); localStorage.clear(); });

describe('Guest', () => {
  test('shows join form when no stored guest', async () => {
    await renderGuest();
    screen.getByLabelText('Your name');
    expect(emitAck).not.toHaveBeenCalled();
  });

  test('joining stores the guest and shows the jam', async () => {
    await renderGuest('/j/aaaaaa');
    await submitName('  Ana ');
    expect(emitAck).toHaveBeenCalledWith(EV.join, { code: 'AAAAAA', name: 'Ana', guestToken: undefined });
    expect(storage.getGuest('AAAAAA')).toEqual({ token: 'tok', name: 'Ana' });
    expect(screen.getByTestId('now-playing-title').textContent).toBe('Song 1');
    screen.getByLabelText('Search songs');
    screen.getByRole('button', { name: 'Remove Song 2' });
    expect(screen.queryByRole('button', { name: 'Remove Song 3' })).toBeNull();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Play next: Song 3' })); });
    expect(emitAck).toHaveBeenLastCalledWith(EV.move, { itemId: 'item3', toIndex: 0 });
  });

  test('tells guests when a song could not be played', async () => {
    emitAck.mockResolvedValue({ ...joined, state: state({ history: [{ ...item(4, 'g1'), failed: true }, { ...item(5, 'g2'), failed: true }, item(6)] }) });
    storage.setGuest('AAAAAA', { token: 'tok', name: 'Ana' });
    await renderGuest();
    screen.getByText("Couldn't play your song: Song 4");
    screen.getByText("Couldn't play: Song 5 (added by Beto)");
    expect(screen.queryByText(/Couldn't play.*Song 6/)).toBeNull();
  });

  test('auto-joins with stored token', async () => {
    storage.setGuest('AAAAAA', { token: 'tok', name: 'Ana' });
    await renderGuest();
    expect(emitAck).toHaveBeenCalledWith(EV.join, { code: 'AAAAAA', name: 'Ana', guestToken: 'tok' });
    expect(screen.queryByLabelText('Your name')).toBeNull();
    screen.getByTestId('now-playing-title');
  });

  test('PARTY_NOT_FOUND shows message', async () => {
    emitAck.mockResolvedValue({ ok: false, error: 'PARTY_NOT_FOUND' });
    await renderGuest();
    await submitName('Ana');
    screen.getByText("That party code doesn't exist or has ended. Ask the host for the new code.");
  });

  test('RATE_LIMITED shows message', async () => {
    emitAck.mockResolvedValue({ ok: false, error: 'RATE_LIMITED' });
    await renderGuest();
    await submitName('Ana');
    screen.getByText('Too many tries — wait a minute.');
  });

  test('follows a rotated code', async () => {
    await renderGuest();
    await submitName('Ana');
    await act(async () => fire(EV.state, state({ version: 2, code: 'BBBBBB' })));
    expect(storage.getGuest('BBBBBB')).toEqual({ token: 'tok', name: 'Ana' });
    expect(screen.getByTestId('path').textContent).toBe('/j/BBBBBB');
    await act(async () => fire('connect'));
    expect(emitAck).toHaveBeenLastCalledWith(EV.join, { code: 'BBBBBB', name: 'Ana', guestToken: 'tok' });
  });

  test('says goodbye when the party ends', async () => {
    await renderGuest();
    await submitName('Ana');
    await act(async () => fire(EV.partyEnded));
    screen.getByText('The party has ended. Thanks for jamming!');
  });

  test('a malformed code in the link is reported without trying to join', async () => {
    await renderGuest('/j/abc');
    screen.getByText("That party code doesn't exist or has ended. Ask the host for the new code.");
    expect(emitAck).not.toHaveBeenCalled();
  });
});
