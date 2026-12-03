import type { VideoInfo } from '@yt-jam/shared';
import type { SearchProvider } from './types.js';

interface Entry<T> { value: T; expiresAt: number }

/** Remembers successful lookups to save YouTube quota. */
export class CachedProvider implements SearchProvider {
  private readonly searches = new Map<string, Entry<VideoInfo[]>>();
  private readonly videos = new Map<string, Entry<VideoInfo>>();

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
    const video = await this.inner.getVideo(videoId);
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

  private write<T>(map: Map<string, Entry<T>>, key: string, value: T): void {
    map.set(key, { value, expiresAt: this.now() + this.ttlMs });
  }
}
