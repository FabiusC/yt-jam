import type { VideoInfo } from '@yt-jam/shared';

export interface SearchProvider {
  search(q: string): Promise<VideoInfo[]>;
  getVideo(videoId: string): Promise<VideoInfo>;
}

export type SearchErrorCode = 'QUOTA_EXCEEDED' | 'VIDEO_UNAVAILABLE' | 'UPSTREAM';

export class SearchError extends Error {
  constructor(public code: SearchErrorCode, message: string = code) {
    super(message);
    this.name = 'SearchError';
  }
}
