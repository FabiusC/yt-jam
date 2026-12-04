import type { VideoInfo } from '@yt-jam/shared';

export interface SearchProvider {
  search(q: string): Promise<VideoInfo[]>;
  getVideo(videoId: string): Promise<VideoInfo>;
  /** The channel to suggest more songs from: the artist's own if it can be found, else the uploader's. */
  findChannel?(v: { title: string; channel: string }): Promise<string | undefined>;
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
