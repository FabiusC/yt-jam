import { describe, expect, test } from 'vitest';
import { JoinCmd, MoveCmd, VideoCmd } from './protocol.js';

describe('protocol schemas', () => {
  test('VideoCmd rejects non-11-char ids', () => {
    expect(VideoCmd.safeParse({ videoId: 'dQw4w9WgXcQ' }).success).toBe(true);
    expect(VideoCmd.safeParse({ videoId: 'short' }).success).toBe(false);
  });
  test('JoinCmd trims name and rejects empty/31+ chars', () => {
    expect(JoinCmd.parse({ code: 'K7QM2X', name: '  Ana ' }).name).toBe('Ana');
    expect(JoinCmd.safeParse({ code: 'K7QM2X', name: '   ' }).success).toBe(false);
    expect(JoinCmd.safeParse({ code: 'K7QM2X', name: 'x'.repeat(31) }).success).toBe(false);
  });
  test('MoveCmd rejects negative index', () => {
    expect(MoveCmd.safeParse({ itemId: 'a', toIndex: -1 }).success).toBe(false);
  });
});
