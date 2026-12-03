# YT Jam

One shared YouTube queue for a party. The host plays music on their own device; guests join from their
phones with a 6-character code or QR and add songs, "play next", and reorder the queue.

## 1. Get a YouTube API key

1. Create a project at <https://console.cloud.google.com/>.
2. Enable **YouTube Data API v3**.
3. Create an **API key** and restrict it to that API.
4. Copy `.env.example` to `.env` and set `YOUTUBE_API_KEY`.

Free quota allows roughly 100 searches a day (check your project's Quotas page). Searches are cached,
and guests can paste a YouTube link when search runs out.

## 2. Run locally

Needs Node 20.12 or newer.

```bash
npm install
npm run dev            # open http://localhost:5173
```

No key yet? Put `SEARCH_PROVIDER=fake` in `.env` to try it with made-up results.

To try it with phones on the same Wi-Fi, run the production build and open `http://<your-computer-ip>:3000`:

```bash
npm run build
node server/dist/index.js
```

## 3. Deploy

Any host that runs a Docker container with WebSockets works. For Render: push this repo, choose
**New > Blueprint** (it reads `render.yaml`), and enter `YOUTUBE_API_KEY` when asked.
Keep `TRUST_PROXY=1` behind a hosting proxy. Run a single instance: parties live in memory, so a restart
or a sleeping free instance ends them.

## Host tips

- Sign in to **YouTube Premium** in the same browser to avoid ads.
- Keep the host page open and on screen. Phones stop web audio when the screen is off or the app is in the background.
- For a TV, a laptop connected or cast to it works best; smart-TV browsers are hit and miss.
- Some videos can't play outside YouTube; they are skipped. A lyric or audio upload usually works.
- The screen-awake feature and "New code" copy need HTTPS (or localhost).

## Tests

```bash
npm test
npx playwright install chromium     # once; or set PW_CHANNEL=msedge / chrome to use an installed browser
npm run e2e
```
