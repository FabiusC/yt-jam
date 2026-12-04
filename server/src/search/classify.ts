import type { VideoInfo, VideoKind } from '@yt-jam/shared';

// Guessed from the channel and title: YouTube does not say which upload is the plain song.
const LYRIC_VIDEO = /\blyrics?\s+video\b|\bvideo\s+(lyrics?|con\s+letra)\b/i;
const CLIP = /\bofficial\s+(?:(?:music|hd|4k)\s+)*video\b|\bmusic\s+video\b|\bv[ií]deo\s*(oficial|clip)\b|\bofficial\s+m\/?v\b|[([]\s*m\/?v\s*[)\]]/i;
const LYRICS = /\b(lyrics?|letra)\b/i;
const AUDIO = /\bofficial\s+audio\b|\baudio\s+oficial\b|[([]\s*audio\s*[)\]]/i;

export function classify(title: string, channel: string): VideoKind {
  if (/ - Topic$/.test(channel)) return 'album'; // YouTube's auto-generated album tracks
  if (LYRIC_VIDEO.test(title)) return 'lyrics';
  if (CLIP.test(title)) return 'video';
  if (LYRICS.test(title)) return 'lyrics';
  if (AUDIO.test(title)) return 'audio';
  return /VEVO$/.test(channel) ? 'video' : 'other';
}

const RANK: Record<VideoKind, number> = { album: 0, audio: 1, lyrics: 2, other: 3, video: 4 };
const MAX_RESULTS = 10;
const MAX_CLIPS = 3;

/** Plain-song uploads first, a few video clips last; relevance order is kept within each group. */
export function songsFirst(videos: VideoInfo[]): VideoInfo[] {
  const sorted = [...videos].sort((a, b) => RANK[a.kind ?? 'other'] - RANK[b.kind ?? 'other']);
  const clips = sorted.filter((v) => v.kind === 'video').slice(0, MAX_CLIPS);
  const songs = sorted.filter((v) => v.kind !== 'video').slice(0, MAX_RESULTS - clips.length);
  return [...songs, ...clips];
}
