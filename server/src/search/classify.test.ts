import { describe, expect, test } from 'vitest';
import { classify, songsFirst } from './classify.js';
import type { VideoInfo } from '@yt-jam/shared';

describe('classify', () => {
  test.each([
    ['Please Please Please', 'Sabrina Carpenter - Topic', 'album'],
    ['Please Please Please (Official Audio)', 'Sabrina Carpenter', 'audio'],
    ['La Costa del Silencio (Audio Oficial)', 'Mago de Oz', 'audio'],
    ['Song [Audio]', 'x', 'audio'],
    ['Resacosix en Hispania (Lyric Video) | RAREZAS', 'Radial ES', 'lyrics'],
    ['Molinos de viento - Letra', 'x', 'lyrics'],
    ['Song (Official Lyric Video)', 'x', 'lyrics'],
    ['Please Please Please (Official Video)', 'Sabrina Carpenter', 'video'],
    ['Song (Official Music Video)', 'x', 'video'],
    ['Fiesta Pagana (Video Oficial)', 'x', 'video'],
    ['Song (Videoclip)', 'x', 'video'],
    ['Artist - Song', 'ArtistVEVO', 'video'],
    ['SAUROM - 02 Acertijos en las Tinieblas', 'Someone', 'other'],
    ['Audioslave - Like a Stone', 'x', 'other'],
    ['Video Games', 'x', 'other'],
  ])('%s / %s is %s', (title, channel, kind) => expect(classify(title, channel)).toBe(kind));

  const of = (id: string, kind: VideoInfo['kind']): VideoInfo =>
    ({ videoId: id, title: id, channel: 'c', durationSec: 1, thumbnail: '', kind });

  test('songsFirst orders album, audio, lyrics, other, then clips, keeping relevance inside each', () => {
    const list = [of('v1', 'video'), of('o1', 'other'), of('l1', 'lyrics'), of('a1', 'audio'), of('t1', 'album'), of('o2', 'other')];
    expect(songsFirst(list).map((v) => v.videoId)).toEqual(['t1', 'a1', 'l1', 'o1', 'o2', 'v1']);
  });

  test('songsFirst returns 10, still keeping up to 3 video clips', () => {
    const list = [...Array.from({ length: 5 }, (_, i) => of(`v${i}`, 'video')), ...Array.from({ length: 20 }, (_, i) => of(`o${i}`, 'other'))];
    const out = songsFirst(list);
    expect(out).toHaveLength(10);
    expect(out.slice(7).map((v) => v.videoId)).toEqual(['v0', 'v1', 'v2']);
  });
});
