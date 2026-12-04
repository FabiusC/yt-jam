import type { VideoInfo } from '@yt-jam/shared';

export interface SearchProvider {
  search(q: string): Promise<VideoInfo[]>;
  getVideo(videoId: string): Promise<VideoInfo>;
  /** The artist's own channel behind this upload, if one has been seen. Costs nothing. */
  officialChannel?(v: { title: string; channel: string }): string | undefined;
  /** The most popular uploads of each channel, in the order asked. */
  popular?(channelIds: string[]): Promise<VideoInfo[][]>;
}

export type SearchErrorCode = 'QUOTA_EXCEEDED' | 'VIDEO_UNAVAILABLE' | 'UPSTREAM';

export class SearchError extends Error {
  constructor(public code: SearchErrorCode, message: string = code) {
    super(message);
    this.name = 'SearchError';
  }
}
