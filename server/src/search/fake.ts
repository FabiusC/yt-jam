import type { VideoInfo } from '@yt-jam/shared';
import { SearchError, type SearchProvider } from './types.js';

function fakeVideo(videoId: string, title: string): VideoInfo {
  return {
    videoId,
    title,
    channel: 'Fake Channel',
    durationSec: 180,
    thumbnail: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
  };
}

/** Deterministic, offline provider for tests and e2e. */
export class FakeProvider implements SearchProvider {
  private readonly seen = new Map<string, VideoInfo>();

  async search(q: string): Promise<VideoInfo[]> {
    return [1, 2, 3, 4, 5].map((n) => {
      const video = fakeVideo(`fake${n}`.padEnd(11, 'x'), `${q} #${n}`);
      this.seen.set(video.videoId, video);
      return video;
    });
  }

  async findChannel(): Promise<string> {
    return 'UCfake';
  }

  async popular(channelIds: string[]): Promise<VideoInfo[][]> {
    return channelIds.map(() => [1, 2, 3, 4, 5, 6].map((n) => {
      const video = fakeVideo(`hit${n}`.padEnd(11, 'x'), `Fake hit #${n}`);
      this.seen.set(video.videoId, video);
      return video;
    }));
  }

  async getVideo(videoId: string): Promise<VideoInfo> {
    if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) throw new SearchError('VIDEO_UNAVAILABLE');
    return this.seen.get(videoId) ?? fakeVideo(videoId, `Fake video ${videoId}`);
  }
}
