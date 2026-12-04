// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { item } from '../test-utils';
import HistoryList from './HistoryList';
import Transport from './Transport';

afterEach(cleanup);

describe('HistoryList', () => {
  test('lists played songs, newest first, and sends one to play next', () => {
    const onReplay = vi.fn();
    render(<HistoryList items={[item(3), { ...item(2), failed: true }, item(1)]} onReplay={onReplay} />);
    expect(screen.getAllByTestId('history-title').map((e) => e.textContent)).toEqual(['Song 3', 'Song 1']);
    fireEvent.click(screen.getByRole('button', { name: 'Play again next: Song 1' }));
    expect(onReplay).toHaveBeenCalledWith('item1');
  });

  test('shows nothing before any song has played', () => {
    const { container } = render(<HistoryList items={[]} onReplay={vi.fn()} />);
    expect(container.textContent).toBe('');
  });
});

describe('Transport', () => {
  test('sends the current song id, and previous is off with no history', () => {
    const run = vi.fn();
    render(<Transport nowPlaying={item(5)} history={[]} run={run} />);
    fireEvent.click(screen.getByRole('button', { name: 'Restart song' }));
    fireEvent.click(screen.getByRole('button', { name: 'Skip song' }));
    expect(run.mock.calls).toEqual([['restart', { itemId: 'item5' }], ['skip', { itemId: 'item5' }]]);
    expect((screen.getByRole('button', { name: 'Previous song' }) as HTMLButtonElement).disabled).toBe(true);
  });

  test('previous is available once something has played, even if nothing is playing', () => {
    const run = vi.fn();
    render(<Transport nowPlaying={null} history={[item(1)]} run={run} />);
    fireEvent.click(screen.getByRole('button', { name: 'Previous song' }));
    expect(run).toHaveBeenCalledWith('previous', { itemId: null });
    expect((screen.getByRole('button', { name: 'Skip song' }) as HTMLButtonElement).disabled).toBe(true);
  });
});
