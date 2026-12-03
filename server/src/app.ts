import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyInstance } from 'fastify';
import { Server } from 'socket.io';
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

  const app = Fastify();
  const io = new Server(app.server, process.env.NODE_ENV === 'production'
    ? {}
    : { cors: { origin: 'http://localhost:5173' } });

  registerSocketHandlers(io, { store, provider: opts.provider, now, joinLimiter });

  app.post('/api/parties', async () => {
    const party = store.create(now());
    return { code: party.code, hostToken: party.hostToken };
  });
  registerRoutes(app, { store, provider: opts.provider, now, searchLimiter });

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
