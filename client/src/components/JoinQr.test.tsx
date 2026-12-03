// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import JoinQr from './JoinQr';

afterEach(cleanup);

test('shows the party code and a QR code for the join link', async () => {
  render(<JoinQr code="K7QM2X" />);
  expect(screen.getByTestId('party-code').textContent).toBe('K7QM2X');
  const img = (await screen.findByRole('img', { name: 'QR code to join party K7QM2X' })) as HTMLImageElement;
  expect(img.src).toMatch(/^data:image\/svg\+xml/);
  screen.getByText(`${location.host}/j/K7QM2X`);
});
