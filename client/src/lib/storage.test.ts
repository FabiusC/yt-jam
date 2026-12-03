// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from 'vitest';
import { storage } from './storage';

afterEach(() => { vi.restoreAllMocks(); localStorage.clear(); });

describe('storage', () => {
  test('keeps host and guest credentials per code', () => {
    storage.setHost('AAAAAA', 'h1');
    storage.setGuest('AAAAAA', { token: 'g1', name: 'Ana' });
    expect(storage.getHost('AAAAAA')).toBe('h1');
    expect(storage.getGuest('AAAAAA')).toEqual({ token: 'g1', name: 'Ana' });
    expect(storage.getHost('BBBBBB')).toBeNull();
    expect(storage.getGuest('BBBBBB')).toBeNull();
  });

  test('still works for this tab when localStorage throws', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    storage.setHost('CCCCCC', 'h2');
    expect(storage.getHost('CCCCCC')).toBe('h2');
  });

  test('ignores a corrupt guest entry', () => {
    localStorage.setItem('ytjam:guest:DDDDDD', '{oops');
    expect(storage.getGuest('DDDDDD')).toBeNull();
  });
});

test('credentials cleared from the browser stay cleared', () => {
  storage.setHost('EEEEEE', 'h3');
  localStorage.clear();
  expect(storage.getHost('EEEEEE')).toBeNull();
});
