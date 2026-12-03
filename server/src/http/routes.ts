import type { FastifyInstance } from 'fastify';
import type { VideoInfo } from '@yt-jam/shared';
import { clientIp } from '../clientIp.js';
import type { PartyStore } from '../party/store.js';
import type { RateLimiter } from '../rateLimit.js';
import { parseVideoId } from '../search/parse.js';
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
}

export function registerRoutes(app: FastifyInstance, deps: RouteDeps): void {
  const { store, provider, now, searchLimiter, searchIpLimiter } = deps;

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
