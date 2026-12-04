import type { VideoInfo } from '@yt-jam/shared';
import { artistCandidates, artistKey, isOfficialChannel } from './artist.js';
import { classify, songsFirst } from './classify.js';
import { parseIsoDuration } from './parse.js';
import { SearchError, type SearchProvider } from './types.js';

const API = 'https://www.googleapis.com/youtube/v3';
const TIMEOUT_MS = 8000;
const POPULAR_PER_CHANNEL = '15';
const IDS_PER_CALL = 50;

interface SearchResponse { items?: { id?: { videoId?: string } }[] }
interface VideoResource {
  id: string;
  snippet: { title: string; channelTitle: string; channelId?: string; thumbnails: { medium?: { url: string } } };
  contentDetails: { duration?: string };
  status: { embeddable?: boolean };
}
interface VideosResponse { items?: VideoResource[] }
interface ErrorResponse { error?: { errors?: { reason?: string }[] } }

/** YouTube Data API v3. Error messages never include the request URL, which carries the key. */
export class YouTubeProvider implements SearchProvider {
  /** Official artist channels seen in any lookup, by artist name. */
  private readonly channels = new Map<string, string>();

  constructor(private readonly apiKey: string, private readonly fetchFn: typeof fetch = fetch) {}

  async search(q: string): Promise<VideoInfo[]> {
    const found = await this.call<SearchResponse>('search', {
      part: 'snippet', type: 'video', videoEmbeddable: 'true', videoCategoryId: '10', maxResults: '25', q, // a wider net finds more album uploads at no extra quota
    });
    const ids = (found.items ?? []).flatMap((item) => item.id?.videoId ?? []);
    return ids.length ? songsFirst(await this.videos(ids)) : [];
  }

  async getVideo(videoId: string): Promise<VideoInfo> {
    const [video] = await this.videos([videoId]);
    if (!video) throw new SearchError('VIDEO_UNAVAILABLE');
    return video;
  }

  officialChannel(v: { title: string; channel: string }): string | undefined {
    for (const name of artistCandidates(v)) {
      const id = this.channels.get(name);
      if (id) return id;
    }
    return undefined;
  }

  async popular(channelIds: string[]): Promise<VideoInfo[][]> {
    const lists = await Promise.all(channelIds.map((id) => this.popularIds(id)));
    const all = [...new Set(lists.flat())];
    const found: VideoInfo[] = [];
    for (let i = 0; i < all.length; i += IDS_PER_CALL) found.push(...await this.videos(all.slice(i, i + IDS_PER_CALL)));
    const byId = new Map(found.map((v) => [v.videoId, v]));
    return lists.map((ids) => ids.flatMap((id) => byId.get(id) ?? []));
  }

  private async popularIds(channelId: string): Promise<string[]> {
    try {
      // "UULP" + the channel id without "UC" is YouTube's most-popular list. Not documented, so it may stop working.
      const res = await this.call<{ items?: { contentDetails?: { videoId?: string } }[] }>('playlistItems', {
        part: 'contentDetails', playlistId: `UULP${channelId.slice(2)}`, maxResults: POPULAR_PER_CHANNEL,
      });
      return (res.items ?? []).flatMap((item) => item.contentDetails?.videoId ?? []);
    } catch (err) {
      if (err instanceof SearchError && err.message.includes('playlistNotFound')) return [];
      throw err;
    }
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
      const upload = { title: v.snippet.title, channel: v.snippet.channelTitle };
      if (v.snippet.channelId && isOfficialChannel(upload)) this.channels.set(artistKey(upload)!, v.snippet.channelId);
      return [{
        videoId: v.id,
        title: v.snippet.title,
        channel: v.snippet.channelTitle,
        durationSec: parseIsoDuration(v.contentDetails.duration ?? ''),
        thumbnail: v.snippet.thumbnails.medium?.url ?? '',
        kind: classify(v.snippet.title, v.snippet.channelTitle),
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
