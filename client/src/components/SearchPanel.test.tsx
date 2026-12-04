// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { Ack } from '@yt-jam/shared';
import { video } from '../test-utils';
import SearchPanel from './SearchPanel';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); });

const headers = { 'x-party-code': 'ABCDEF', 'x-token': 't' };
const respond = (status: number, body: unknown) => {
  const fn = vi.fn().mockImplementation(async () => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal('fetch', fn);
  return fn;
};

function setup(ack: Ack = { ok: true }) {
  const onAdd = vi.fn().mockResolvedValue(ack);
  const onPlayNext = vi.fn().mockResolvedValue(ack);
  render(<SearchPanel authHeaders={headers} onAdd={onAdd} onPlayNext={onPlayNext} />);
  return { onAdd, onPlayNext };
}
function search(q: string) {
  fireEvent.change(screen.getByLabelText('Search songs'), { target: { value: q } });
  fireEvent.click(screen.getByRole('button', { name: 'Search' }));
}

describe('SearchPanel', () => {
  test('503 QUOTA_EXCEEDED shows paste-link message', async () => {
    respond(503, { error: 'QUOTA_EXCEEDED' });
    setup();
    search('daft punk');
    await screen.findByText('Search is out for today — paste a YouTube link instead.');
  });

  test('429 shows the slow-down message', async () => {
    respond(429, { error: 'RATE_LIMITED' });
    setup();
    search('daft punk');
    await screen.findByText('Slow down a bit — try again in a minute.');
  });

  test('typing alone never searches; Enter does', async () => {
    vi.useFakeTimers();
    const fetchMock = respond(200, [video(1)]);
    setup();
    fireEvent.change(screen.getByLabelText('Search songs'), { target: { value: 'daft punk' } });
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(fetchMock).not.toHaveBeenCalled(); // no quota spent until the guest asks
    await act(async () => { fireEvent.submit(screen.getByRole('search')); });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('/api/search?q=daft%20punk', { headers });
    screen.getByText('Song 1');
  });

  test('Add and Play next send the video and confirm', async () => {
    respond(200, [video(1)]);
    const { onAdd, onPlayNext } = setup();
    search('x');
    fireEvent.click(await screen.findByRole('button', { name: 'Add' }));
    await screen.findByText('Added!');
    expect(onAdd).toHaveBeenCalledWith(video(1));
    fireEvent.click(screen.getByRole('button', { name: 'Play next' }));
    await screen.findByText('Added!');
    expect(onPlayNext).toHaveBeenCalledWith(video(1));
    expect(screen.getAllByTestId('result')).toHaveLength(1);
  });

  test('an unplayable video explains itself', async () => {
    respond(200, [video(1)]);
    setup({ ok: false, error: 'VIDEO_UNAVAILABLE' });
    search('x');
    fireEvent.click(await screen.findByRole('button', { name: 'Add' }));
    await screen.findByText("That video can't be played here. Try another version (lyrics or audio).");
  });
});
