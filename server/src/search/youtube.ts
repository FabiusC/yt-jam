import type { VideoInfo } from '@yt-jam/shared';
import { parseIsoDuration } from './parse.js';
import { SearchError, type SearchProvider } from './types.js';

const API = 'https://www.googleapis.com/youtube/v3';
const TIMEOUT_MS = 8000;

interface SearchResponse { items?: { id?: { videoId?: string } }[] }
interface VideoResource {
  id: string;
  snippet: { title: string; channelTitle: string; thumbnails: { medium?: { url: string } } };
  contentDetails: { duration?: string };
  status: { embeddable?: boolean };
}
interface VideosResponse { items?: VideoResource[] }
interface ErrorResponse { error?: { errors?: { reason?: string }[] } }

/** YouTube Data API v3. Error messages never include the request URL, which carries the key. */
export class YouTubeProvider implements SearchProvider {
  constructor(private readonly apiKey: string, private readonly fetchFn: typeof fetch = fetch) {}

  async search(q: string): Promise<VideoInfo[]> {
    const found = await this.call<SearchResponse>('search', {
      part: 'snippet', type: 'video', videoEmbeddable: 'true', videoCategoryId: '10', maxResults: '10', q,
    });
    const ids = (found.items ?? []).flatMap((item) => item.id?.videoId ?? []);
    return ids.length ? this.videos(ids) : [];
  }

  async getVideo(videoId: string): Promise<VideoInfo> {
    const [video] = await this.videos([videoId]);
    if (!video) throw new SearchError('VIDEO_UNAVAILABLE');
    return video;
  }

  /** Details for the embeddable videos among `ids`, in the order given. */
  private async videos(ids: string[]): Promise<VideoInfo[]> {
    const res = await this.call<VideosResponse>('videos', {
      part: 'snippet,contentDetails,status', id: ids.join(','),
    });
    const byId = new Map((res.items ?? []).map((v) => [v.id, v]));
    return ids.flatMap((id) => {
      const v = byId.get(id);
      if (!v || v.status.embeddable === false) return [];
      return [{
        videoId: v.id,
        title: v.snippet.title,
        channel: v.snippet.channelTitle,
        durationSec: parseIsoDuration(v.contentDetails.duration ?? ''),
        thumbnail: v.snippet.thumbnails.medium?.url ?? '',
      }];
    });
  }

  private async call<T>(resource: string, params: Record<string, string>): Promise<T> {
    const url = `${API}/${resource}?${new URLSearchParams({ ...params, key: this.apiKey })}`;
    let status: number;
    let ok: boolean;
    let body: unknown;
    try {
      const res = await this.fetchFn(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      ({ status, ok } = res);
      body = await res.json().catch(() => null);
    } catch {
      throw new SearchError('UPSTREAM', `youtube ${resource}: request failed`);
    }
    if (ok && body) return body as T;
    const reason = (body as ErrorResponse | null)?.error?.errors?.[0]?.reason;
    if (status === 403 && reason === 'quotaExceeded') throw new SearchError('QUOTA_EXCEEDED');
    throw new SearchError('UPSTREAM', `youtube ${resource}: HTTP ${status} ${reason ?? ''}`.trim());
  }
}
