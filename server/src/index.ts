import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildApp } from './app.js';
import { CachedProvider } from './search/cache.js';
import { FakeProvider } from './search/fake.js';
import type { SearchProvider } from './search/types.js';
import { YouTubeProvider } from './search/youtube.js';

// Optional repo-root .env (same relative path from src/ and dist/). Real environment variables win.
const envFile = fileURLToPath(new URL('../../.env', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

function chooseProvider(): SearchProvider {
  if (process.env.SEARCH_PROVIDER === 'fake') return new FakeProvider();
  const key = process.env.YOUTUBE_API_KEY;
  if (!key) {
    console.error('YOUTUBE_API_KEY is not set. Set it (environment or .env), or run with SEARCH_PROVIDER=fake.');
    process.exit(1);
  }
  return new CachedProvider(new YouTubeProvider(key));
}

const clientDir = fileURLToPath(new URL('../../client/dist', import.meta.url));

const { app } = await buildApp({
  provider: chooseProvider(),
  clientDir: existsSync(clientDir) ? clientDir : undefined,
});
const address = await app.listen({ port: Number(process.env.PORT || 3000), host: '0.0.0.0' });
console.log(`YT Jam server listening on ${address}`);
