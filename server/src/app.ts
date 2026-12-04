import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyInstance } from 'fastify';
import { Server } from 'socket.io';
import { clientIp } from './clientIp.js';
import { registerRoutes } from './http/routes.js';
import { PartyStore } from './party/store.js';
import { RateLimiter } from './rateLimit.js';
import { closeParty, registerSocketHandlers } from './realtime/socket.js';
import type { SearchProvider } from './search/types.js';

const SWEEP_EVERY_MS = 10 * 60_000;

export interface AppOptions {
  provider: SearchProvider;
  now?: () => number;
  /** Absolute path of the built client; when set, the server serves it. */
  clientDir?: string;
}

export async function buildApp(opts: AppOptions): Promise<{ app: FastifyInstance; io: Server; store: PartyStore }> {
  const now = opts.now ?? Date.now;
  const store = new PartyStore();
  const joinLimiter = new RateLimiter(10, 60_000);
  const searchLimiter = new RateLimiter(10, 60_000);
  // Per address: tokens are free to mint, so the per-token limit alone protects nothing.
  const searchIpLimiter = new RateLimiter(30, 60_000);
  const suggestLimiter = new RateLimiter(60, 60_000);
  const createLimiter = new RateLimiter(10, 10 * 60_000);
  const lookupLimiter = new RateLimiter(20, 60_000);

  const app = Fastify();
  const io = new Server(app.server, process.env.NODE_ENV === 'production'
    ? {}
    : { cors: { origin: 'http://localhost:5173' } });

  registerSocketHandlers(io, { store, provider: opts.provider, now, joinLimiter, lookupLimiter });

  app.post('/api/parties', async (request, reply) => {
    if (!createLimiter.check(clientIp(request.headers, request.ip), now())) {
      return reply.code(429).send({ error: 'RATE_LIMITED' });
    }
    const party = store.create(now());
    return { code: party.code, hostToken: party.hostToken };
  });
  registerRoutes(app, { store, provider: opts.provider, now, searchLimiter, searchIpLimiter, suggestLimiter });

  if (opts.clientDir) {
    await app.register(fastifyStatic, { root: opts.clientDir });
    // Client-side routes (/host/:code, /j/:code) all load the same page.
    app.setNotFoundHandler((request, reply) => {
      const isPage = request.method === 'GET' && !/^\/(api|socket\.io)(\/|\?|$)/.test(request.url);
      return isPage ? reply.sendFile('index.html') : reply.code(404).send({ error: 'NOT_FOUND' });
    });
  }

  const sweeper = setInterval(() => {
    for (const party of store.sweep(now())) closeParty(io, store, party);
    joinLimiter.prune(now());
    searchLimiter.prune(now());
    searchIpLimiter.prune(now());
    createLimiter.prune(now());
    suggestLimiter.prune(now());
    lookupLimiter.prune(now());
  }, SWEEP_EVERY_MS);
  sweeper.unref();

  // Open sockets would otherwise keep the HTTP server from closing.
  app.addHook('preClose', async () => {
    clearInterval(sweeper);
    io.disconnectSockets(true);
    io.engine.close();
  });

  return { app, io, store };
}
