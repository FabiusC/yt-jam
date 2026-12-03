// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { item } from '../test-utils';
import QueueList from './QueueList';

afterEach(cleanup);

const items = [item(1, 'g1'), item(2, 'g2'), item(3, 'g1')];
const button = (name: string) => screen.getByRole('button', { name }) as HTMLButtonElement;

function setup(props: Partial<Parameters<typeof QueueList>[0]> = {}) {
  const onMove = vi.fn();
  const onRemove = vi.fn();
  render(<QueueList items={items} myId="g1" canRemoveAll={false} onMove={onMove} onRemove={onRemove} {...props} />);
  return { onMove, onRemove };
}

describe('QueueList', () => {
  test('▲ disabled on first row', () => {
    setup();
    expect(button('Move up Song 1').disabled).toBe(true);
    expect(button('Move up Song 2').disabled).toBe(false);
    expect(button('Move down Song 3').disabled).toBe(true);
  });

  test('Play next sends a queued song to the front', () => {
    const { onMove } = setup();
    expect(button('Play next: Song 1').disabled).toBe(true);
    fireEvent.click(button('Play next: Song 3'));
    expect(onMove).toHaveBeenCalledWith('item3', 0);
  });

  test('clicking ▼ on row 0 calls onMove(id0, 1)', () => {
    const { onMove } = setup();
    fireEvent.click(button('Move down Song 1'));
    expect(onMove).toHaveBeenCalledWith('item1', 1);
    fireEvent.click(button('Move up Song 3'));
    expect(onMove).toHaveBeenLastCalledWith('item3', 1);
  });

  test('remove shown only for own items when canRemoveAll=false', () => {
    const { onRemove } = setup();
    expect(screen.queryByRole('button', { name: 'Remove Song 2' })).toBeNull();
    fireEvent.click(button('Remove Song 3'));
    expect(onRemove).toHaveBeenCalledWith('item3');
  });

  test('the host can remove any song', () => {
    setup({ myId: 'host', canRemoveAll: true });
    expect(screen.getAllByRole('button', { name: /^Remove / })).toHaveLength(3);
  });

  test('rows show title and who added them', () => {
    setup();
    expect(screen.getAllByTestId('queue-title').map((e) => e.textContent)).toEqual(['Song 1', 'Song 2', 'Song 3']);
    expect(screen.getAllByTestId('queue-item')[1].textContent).toContain('added by Beto');
  });

  test('empty queue invites a search', () => {
    setup({ items: [] });
    screen.getByText('Nothing queued yet. Search for a song to get the party going.');
  });
});
