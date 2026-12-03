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
  /** Serve the built client (not implemented yet). */
  serveClient?: boolean;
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
