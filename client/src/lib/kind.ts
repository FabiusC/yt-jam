import type { VideoKind } from '@yt-jam/shared';

export const KIND_LABEL: Record<VideoKind, string> = {
  album: 'Audio · album version',
  audio: 'Audio',
  lyrics: 'Lyrics',
  video: 'Video clip · may have intros or skits',
  other: '',
};
