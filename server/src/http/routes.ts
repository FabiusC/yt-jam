import type { FastifyInstance } from 'fastify';
import type { VideoInfo } from '@yt-jam/shared';
import { clientIp } from '../clientIp.js';
import type { PartyStore } from '../party/store.js';
import type { RateLimiter } from '../rateLimit.js';
import { parseVideoId } from '../search/parse.js';
import { suggest } from '../search/suggest.js';
import { SearchError, type SearchErrorCode, type SearchProvider } from '../search/types.js';

const MAX_QUERY = 500;
const STATUS: Record<SearchErrorCode, number> = { QUOTA_EXCEEDED: 503, VIDEO_UNAVAILABLE: 404, UPSTREAM: 502 };

export interface RouteDeps {
  store: PartyStore;
  provider: SearchProvider;
  now: () => number;
  /** Counts searches per party token. */
  searchLimiter: RateLimiter;
  /** Counts searches per IP. */
  searchIpLimiter: RateLimiter;
  /** Counts suggestion requests per party token. */
  suggestLimiter: RateLimiter;
}

export function registerRoutes(app: FastifyInstance, deps: RouteDeps): void {
  const { store, provider, now, searchLimiter, searchIpLimiter, suggestLimiter } = deps;

  const isMember = (code: unknown, token: unknown): token is string => {
    if (typeof code !== 'string' || typeof token !== 'string') return false;
    const party = store.findByCode(code);
    return !!party && (token === party.hostToken || party.guests.has(token));
  };

  const lookUp = async (q: string): Promise<VideoInfo[]> => {
    const id = parseVideoId(q);
    if (!id) return provider.search(q);
    try {
      return [await provider.getVideo(id)];
    } catch (err) {
      // A bare 11-character word ("radioactive") looks like an id; if no such video exists, search for it.
      if (id === q && err instanceof SearchError && err.code === 'VIDEO_UNAVAILABLE') return provider.search(q);
      throw err;
    }
  };

  app.get('/healthz', async () => 'ok');

  app.get('/api/suggestions', async (request, reply) => {
    const token = request.headers['x-token'];
    const code = request.headers['x-party-code'];
    if (!isMember(code, token)) return reply.code(401).send({ error: 'FORBIDDEN' });
    const party = store.findByCode(code as string)!;
    const songs = [...(party.nowPlaying ? [party.nowPlaying] : []), ...party.queue, ...party.history];
    const { item } = request.query as { item?: unknown };
    const seed = songs.find((s) => s.id === item);
    if (!seed) return reply.code(404).send({ error: 'NOT_FOUND' });
    if (!suggestLimiter.check(token, now())) return reply.code(429).send({ error: 'RATE_LIMITED' });
    try {
      return await suggest(provider, seed, songs);
    } catch (err) {
      const failure: SearchErrorCode = err instanceof SearchError ? err.code : 'UPSTREAM';
      if (failure === 'UPSTREAM') console.error('suggestions failed', err);
      return reply.code(STATUS[failure]).send({ error: failure });
    }
  });

  app.get('/api/search', async (request, reply) => {
    const token = request.headers['x-token'];
    if (!isMember(request.headers['x-party-code'], token)) return reply.code(401).send({ error: 'FORBIDDEN' });

    const raw = (request.query as { q?: unknown }).q;
    const q = typeof raw === 'string' ? raw.trim() : '';
    if (!q || q.length > MAX_QUERY) return reply.code(400).send({ error: 'INVALID' });

    const ip = clientIp(request.headers, request.ip);
    if (searchIpLimiter.isLimited(ip, now()) || !searchLimiter.check(token, now())) {
      return reply.code(429).send({ error: 'RATE_LIMITED' });
    }
    searchIpLimiter.record(ip, now());

    try {
      return await lookUp(q);
    } catch (err) {
      const code: SearchErrorCode = err instanceof SearchError ? err.code : 'UPSTREAM';
      if (code === 'UPSTREAM') console.error('search failed', err);
      return reply.code(STATUS[code]).send({ error: code });
    }
  });
}
