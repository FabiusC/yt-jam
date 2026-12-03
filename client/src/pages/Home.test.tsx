// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useParams } from 'react-router-dom';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { storage } from '../lib/storage';
import Home from './Home';

function Landed({ kind }: { kind: string }) {
  return <p>{kind} {useParams().code}</p>;
}
const renderHome = () => render(
  <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/host/:code" element={<Landed kind="host" />} />
      <Route path="/j/:code" element={<Landed kind="guest" />} />
    </Routes>
  </MemoryRouter>,
);

afterEach(() => { cleanup(); vi.unstubAllGlobals(); localStorage.clear(); });

describe('Home', () => {
  test('Start a party creates it, stores the host token and opens the host page', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ code: 'K7QM2X', hostToken: 'secret' })));
    vi.stubGlobal('fetch', fetchMock);
    renderHome();
    fireEvent.click(screen.getByRole('button', { name: 'Start a party' }));
    await screen.findByText('host K7QM2X');
    expect(fetchMock).toHaveBeenCalledWith('/api/parties', { method: 'POST' });
    expect(storage.getHost('K7QM2X')).toBe('secret');
  });

  test('shows an error when the party cannot be created', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('nope', { status: 500 })));
    renderHome();
    fireEvent.click(screen.getByRole('button', { name: 'Start a party' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/couldn't start/i);
  });

  test('Join upper-cases the code and needs 6 characters', async () => {
    renderHome();
    const input = screen.getByLabelText('Party code') as HTMLInputElement;
    const join = screen.getByRole('button', { name: 'Join' }) as HTMLButtonElement;
    fireEvent.change(input, { target: { value: 'k7q' } });
    expect(join.disabled).toBe(true);
    fireEvent.change(input, { target: { value: 'k7qm2x' } });
    expect(input.value).toBe('K7QM2X');
    fireEvent.click(join);
    await screen.findByText('guest K7QM2X');
  });
});
