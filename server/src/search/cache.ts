import type { VideoInfo } from '@yt-jam/shared';
import { SearchError, type SearchProvider } from './types.js';

const UNAVAILABLE_TTL_MS = 10 * 60_000;

interface Entry<T> { value: T; expiresAt: number }

/** Remembers lookups, including unplayable ids, to save YouTube quota. */
export class CachedProvider implements SearchProvider {
  private readonly searches = new Map<string, Entry<VideoInfo[]>>();
  private readonly videos = new Map<string, Entry<VideoInfo>>();

  private readonly unavailable = new Map<string, Entry<true>>();

  constructor(
    private readonly inner: SearchProvider,
    private readonly ttlMs = 24 * 3600_000,
    private readonly now: () => number = Date.now,
  ) {}

  async search(q: string): Promise<VideoInfo[]> {
    const key = q.trim().toLowerCase().replace(/\s+/g, ' ');
    const hit = this.read(this.searches, key);
    if (hit) return hit;
    const results = await this.inner.search(q);
    this.write(this.searches, key, results);
    // Adding a search result then needs no second upstream call.
    for (const video of results) this.write(this.videos, video.videoId, video);
    return results;
  }

  async getVideo(videoId: string): Promise<VideoInfo> {
    const hit = this.read(this.videos, videoId);
    if (hit) return hit;
    if (this.read(this.unavailable, videoId)) throw new SearchError('VIDEO_UNAVAILABLE');
    let video: VideoInfo;
    try {
      video = await this.inner.getVideo(videoId);
    } catch (err) {
      if (err instanceof SearchError && err.code === 'VIDEO_UNAVAILABLE') {
        this.write(this.unavailable, videoId, true, UNAVAILABLE_TTL_MS);
      }
      throw err;
    }
    this.write(this.videos, videoId, video);
    return video;
  }

  private read<T>(map: Map<string, Entry<T>>, key: string): T | undefined {
    const entry = map.get(key);
    if (!entry) return undefined;
    if (this.now() < entry.expiresAt) return entry.value;
    map.delete(key);
    return undefined;
  }

  private write<T>(map: Map<string, Entry<T>>, key: string, value: T, ttlMs = this.ttlMs): void {
    map.set(key, { value, expiresAt: this.now() + ttlMs });
  }
}
