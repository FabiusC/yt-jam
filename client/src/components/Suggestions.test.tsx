// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { video } from '../test-utils';
import Suggestions from './Suggestions';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const headers = { 'x-party-code': 'ABCDEF', 'x-token': 't' };
const respond = (status: number, body: unknown) => {
  const fn = vi.fn().mockImplementation(async () => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal('fetch', fn);
  return fn;
};
const ok = vi.fn().mockResolvedValue({ ok: true });
const panel = (itemId: string, songs: string) =>
  <Suggestions itemId={itemId} artist="Band" songs={songs} authHeaders={headers} onAdd={ok} onPlayNext={ok} />;

describe('Suggestions', () => {
  test('lists more from the artist, reloads when the party changes, and adds a pick', async () => {
    const fetchMock = respond(200, [{ ...video(7), kind: 'video' }]);
    const view = render(panel('item1', 'a'));
    screen.getByRole('heading', { name: 'More from Band' });
    await screen.findByText('Song 7');
    screen.getByText('Video clip · 3:20');
    expect(fetchMock).toHaveBeenCalledWith('/api/suggestions?item=item1', { headers });
    view.rerender(panel('item1', 'a'));
    view.rerender(panel('item1', 'a,b'));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    fireEvent.click(screen.getByRole('button', { name: 'Add Song 7' }));
    await screen.findByText('Added!');
    expect(ok).toHaveBeenCalledWith({ ...video(7), kind: 'video' });
  });

  test('says so when there is nothing to suggest', async () => {
    respond(200, []);
    render(panel('item1', 'a'));
    await screen.findByText('No suggestions for this artist yet. Searching for them helps find some.');
  });

  test('explains a spent quota', async () => {
    respond(503, { error: 'QUOTA_EXCEEDED' });
    render(panel('item1', 'a'));
    await screen.findByRole('alert');
  });
});
