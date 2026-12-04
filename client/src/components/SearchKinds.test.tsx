// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { video } from '../test-utils';
import SearchPanel from './SearchPanel';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

test('labels each result and separates video clips under their own heading', async () => {
  const results = [{ ...video(1), kind: 'album' }, { ...video(2), kind: 'lyrics' }, { ...video(3), kind: 'other' }, { ...video(4), kind: 'video' }];
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(results))));
  render(<SearchPanel authHeaders={{ 'x-party-code': 'AAAAAA', 'x-token': 't' }} onAdd={vi.fn()} onPlayNext={vi.fn()} />);
  fireEvent.change(screen.getByLabelText('Search songs'), { target: { value: 'x' } });
  await act(async () => { fireEvent.submit(screen.getByRole('search')); });
  screen.getByText('Audio · album version');
  screen.getByText('Lyrics');
  screen.getByText('Video clip · may have intros or skits');
  screen.getByRole('heading', { name: 'Video clips' });
  expect(screen.getAllByTestId('result').map((r) => r.querySelector('.title')!.textContent)).toEqual(['Song 1', 'Song 2', 'Song 3', 'Song 4']);
});
