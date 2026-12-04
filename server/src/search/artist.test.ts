import { describe, expect, test } from 'vitest';
import { artistKey, isOfficialChannel, songKey } from './artist.js';

describe('artist names', () => {
  test.each([
    ['Please Please Please', 'Sabrina Carpenter - Topic'],
    ['Sabrina Carpenter - Espresso', 'SabrinaCarpenterVEVO'],
    ['Sabrina Carpenter - Taste (Official Video)', 'Sabrina Carpenter'],
  ])('%s on %s is the same artist', (title, channel) => {
    expect(artistKey({ title, channel })).toBe('sabrinacarpenter');
  });

  test('accents and "Official" do not matter', () => {
    expect(artistKey({ title: 'Rosalía - Despechá', channel: 'ROSALIA Official' })).toBe('rosalia');
  });

  test('a channel uploading other people\'s songs is nobody\'s official channel', () => {
    const v = { title: 'Daft Punk - One More Time (Lyrics)', channel: 'Cool Lyrics' };
    expect(artistKey(v)).toBeUndefined();
    expect(isOfficialChannel(v)).toBe(false);
  });

  test('Topic channels have no song list, so they are not official channels', () => {
    expect(isOfficialChannel({ title: 'x', channel: 'Band - Topic' })).toBe(false);
    expect(isOfficialChannel({ title: 'Band - x', channel: 'BandVEVO' })).toBe(true);
  });

  test('uploads of one song share a song key', () => {
    expect(songKey('Sabrina Carpenter - Espresso (Official Video)')).toBe(songKey('Espresso'));
    expect(songKey('Espresso [Lyrics]')).toBe('espresso');
    expect(songKey('Minecraft Volume Alpha - 18 - Sweden')).toBe(songKey('Sweden'));
  });
});
