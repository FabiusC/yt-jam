// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import type { PartyState } from '@yt-jam/shared';
import { item } from '../test-utils';
import Jukebox from './Jukebox';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const actions = { run: vi.fn(), onMove: vi.fn(), onRemove: vi.fn(), onReplay: vi.fn(), add: vi.fn(), playNext: vi.fn() };
const state: PartyState = {
  code: 'AAAAAA', version: 1, serverNow: 0, nowPlaying: { ...item(2), channel: 'Current - Topic' },
  playback: { state: 'playing', positionSec: 0, updatedAt: 0 },
  queue: [{ ...item(3), channel: 'ComingVEVO' }], history: [{ ...item(1), title: 'Earlier - Old one', channel: 'Uploader' }],
};
const show = (over: Partial<PartyState> = {}) => render(
  <Jukebox state={{ ...state, ...over }} myId="g1" canRemoveAll={false} actions={actions}
    authHeaders={{ 'x-party-code': 'AAAAAA', 'x-token': 't' }} />,
);

test('tabs name the previous, current and next artist; touching one shows its suggestions', async () => {
  const fetchMock = vi.fn(async () => new Response('[]'));
  vi.stubGlobal('fetch', fetchMock);
  show();
  expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['QueueUp next', 'PreviousEarlier', 'PlayingCurrent', 'NextComing']);
  expect(screen.getAllByTestId('queue-title')).toHaveLength(1);
  await act(async () => { fireEvent.click(screen.getByRole('tab', { name: /Coming/ })); });
  screen.getByRole('heading', { name: 'More from Coming' });
  expect(fetchMock).toHaveBeenCalledWith('/api/suggestions?item=item3', expect.anything());
  expect(screen.queryByTestId('queue-title')).toBeNull();
});

test('a tab with no song is off, and Played swaps the queue for the history', () => {
  show({ queue: [] });
  expect((screen.getByRole('tab', { name: /None yet/ }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Played (1)' }));
  expect(screen.getByTestId('history-title').textContent).toBe('Earlier - Old one');
});

test('search results take the place of the tabs', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response('[]')));
  show();
  fireEvent.change(screen.getByLabelText('Search songs'), { target: { value: 'x' } });
  await act(async () => { fireEvent.submit(screen.getByRole('search')); });
  expect(screen.queryByRole('tab')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Close results' }));
  expect(screen.getAllByRole('tab')).toHaveLength(4);
});
