import { defineConfig } from '@playwright/test';

const PORT = 3100;

export default defineConfig({
  testDir: 'e2e',
  workers: 1,
  // PW_CHANNEL=msedge or chrome uses an installed browser instead of Playwright's download.
  use: { baseURL: `http://localhost:${PORT}`, channel: process.env.PW_CHANNEL || undefined },
  webServer: {
    command: 'npm run build && node server/dist/index.js',
    url: `http://localhost:${PORT}/healthz`,
    reuseExistingServer: false,
    timeout: 180_000,
    env: { SEARCH_PROVIDER: 'fake', VITE_FAKE_PLAYER: '1', PORT: String(PORT) },
  },
});
