import { describe, expect, test } from 'vitest';
import { generateCode, generateToken } from './codes.js';
import { PartyStore } from './store.js';

const H12 = 12 * 3600_000;

describe('codes', () => {
  test('codes use safe alphabet', () => {
    for (let i = 0; i < 1000; i++) {
      const c = generateCode();
      expect(c).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{6}$/);
      expect(c).not.toMatch(/[01OIL]/);
    }
  });
  test('tokens are 32 random bytes, base64url', () => {
    const t = generateToken();
    expect(t).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(generateToken()).not.toBe(t);
  });
});

describe('PartyStore', () => {
  test('create starts an idle party that can be found', () => {
    const s = new PartyStore();
    const p = s.create(7);
    expect(p).toMatchObject({ createdAt: 7, lastActivity: 7, version: 0, nowPlaying: null, queue: [], history: [] });
    expect(p.playback.state).toBe('idle');
    expect(s.findByCode(p.code)).toBe(p);
    expect(s.findById(p.id)).toBe(p);
  });

  test('findByCode is case-insensitive', () => {
    const s = new PartyStore();
    const p = s.create(0);
    expect(s.findByCode(p.code.toLowerCase())).toBe(p);
  });

  test('rotateCode invalidates old code', () => {
    const s = new PartyStore();
    const p = s.create(0);
    const old = p.code;
    const next = s.rotateCode(p);
    expect(next).not.toBe(old);
    expect(p.code).toBe(next);
    expect(p.version).toBe(1);
    expect(s.findByCode(old)).toBeUndefined();
    expect(s.findByCode(next)).toBe(p);
  });

  test('end removes the party', () => {
    const s = new PartyStore();
    const p = s.create(0);
    s.end(p);
    expect(s.findByCode(p.code)).toBeUndefined();
    expect(s.findById(p.id)).toBeUndefined();
  });

  test('sweep removes parties idle > 12h', () => {
    const s = new PartyStore();
    const p = s.create(1000);
    expect(s.sweep(1000 + H12 - 1)).toEqual([]);
    expect(s.findByCode(p.code)).toBe(p);
    expect(s.sweep(1000 + H12 + 1)).toEqual([p]);
    expect(s.findByCode(p.code)).toBeUndefined();
  });
});
