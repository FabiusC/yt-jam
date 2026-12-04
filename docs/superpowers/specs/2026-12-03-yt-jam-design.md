# YT Jam — Design

Date: 2026-12-03
Status: Draft (host-of-project calls marked "my call" can be corrected)

## Intent

A shared music queue for a party. One host plays music from their own device
(phone, TV, laptop, phone + speaker) using their YouTube Premium account. Guests
open a web page on their phones, join with a party key, and add songs to the
host's live queue — without ever getting access to the host's Google account.

**Why a queue and not a playlist:** fairness. A shuffled playlist can skip
someone's song all night; a queue guarantees every added song is played, in an
order everyone can see.

## Goals

- Guests join from a phone browser with a party code or QR — no install, no account.
- Guests can: search & add a song to the end, add as "play next", move any song
  up/down, see what's playing and what's coming.
- Host device plays the queue continuously, ad-free (host signed in to YouTube Premium in that browser).
- Every change appears on the host screen and all guest screens in ≤ 1 second.

## Non-goals (v1)

- Controlling the native YouTube / YouTube Music app queue (no public API exists).
- User accounts for guests, voting, per-person limits, moderation workflows.
  The user explicitly chose: unlimited "play next" and free reordering — trust the people.
- Multiple simultaneous playback devices per party.

## Anti-goals (would be a failure even if it "works")

- Guests ever touching or seeing the host's Google credentials.
- A song someone added silently disappearing or never playing.
- Queue on guest phones visibly out of sync with what the host is playing.

## Constraints

- **YouTube has no API for the live queue** of the YouTube/YT Music apps, so our
  web app must *be* the player, using the official YouTube IFrame Player API.
- **Premium:** embedded playback is ad-free when the browser is signed in to a
  Premium account. The host must be signed in to YouTube in the browser that
  runs the host screen.
- **Phone as host:** a browser page cannot keep playing with the screen off or
  the browser in the background. Host page must stay open in the foreground; we
  use the Screen Wake Lock API to keep the screen on. iOS requires a user tap
  before audio starts ("Start party" button).
- **TV as host:** smart-TV browsers vary in quality. Recommended: laptop/PC
  connected or cast to the TV. Smart-TV browser is best-effort.
- **Embedding restrictions:** some official label videos refuse playback on
  other sites. Search must filter to embeddable videos; the player must skip
  any video that errors (error codes 101/150) and mark it in the queue.
- **Search quota:** YouTube Data API v3 `search.list` costs 100 of the default
  10,000 daily units (~100 searches/day). `videos.list` costs 1 unit.

## Approaches considered

1. **Our web app is the player (CHOSEN).** Host screen embeds YouTube's player;
   our server owns the queue; guests change it over WebSockets. Full control
   over order, real-time sync, and fairness. Cost: host page must stay open.
2. **Shared YouTube playlist via Data API.** Guests' picks inserted into a host
   playlist played in the YouTube app. Rejected: the app shuffles / doesn't pick
   up new items reliably mid-session (fairness problem the user called out),
   inserts cost 50 units each, needs host OAuth tokens on our server.
3. **Unofficial YouTube Music queue control.** Rejected: breaks often, violates
   ToS, needs the host's session cookies on a server.

Real-time transport sub-choice (my call): a small Node server with WebSockets
(Socket.IO) over a hosted realtime DB (Firebase/Supabase), because we need a
backend anyway to hide the YouTube API key and cache search, and a single
authoritative server makes concurrent reordering simple.

## Design

### Roles & keys

- **Host** opens the site → "Create party". Server returns:
  - `partyCode`: 6 characters, uppercase, no ambiguous chars (e.g. `K7QM2X`) — shared with guests.
  - `hostToken`: long random secret, stored in host browser `localStorage`. Required for host-only actions.
- **Guests** join via `https://<site>/j/K7QM2X` (QR shown on host screen) or by typing the code.
  They pick a display name; server issues a `guestToken` (stored in `localStorage`) so their
  songs show "added by Ana" and rejoining after a refresh keeps their identity.
- "Host must be logged in" = signed in to **YouTube Premium in the host browser** (for ad-free
  playback). Our app itself has no host login in v1 — possession of `hostToken` is the host identity. (my call)
- Host can **rotate the party code** (old code stops working for new joins) and **end the party**.

### Permissions

| Action | Guest | Host |
|---|---|---|
| Search, add to end | ✅ | ✅ |
| Play next (insert at position 0 of upcoming) | ✅ unlimited | ✅ |
| Move any song up/down / drag to position | ✅ (my call: "move the queue as they want" = any song) | ✅ |
| Remove a song | own songs only (my call) | ✅ any |
| Skip, restart, previous song; replay a played song next | ✅ (added later at the user's request) | ✅ |
| Play/pause, seek, volume | ❌ | ✅ |
| Rotate code, end party | ❌ | ✅ |

### Data model (server, in memory)

```ts
Party {
  code: string; hostToken: string; createdAt: number;
  version: number;                 // increments on every change
  nowPlaying: QueueItem | null;
  playback: { state: 'playing'|'paused'|'idle'; positionSec: number; updatedAt: number };
  queue: QueueItem[];              // upcoming, in order
  history: QueueItem[];            // played, last 50
  guests: Map<guestToken, { name: string }>;
}
QueueItem { id: string; videoId: string; title: string; channel: string;
            durationSec: number; thumbnail: string; addedBy: string; addedAt: number }
```

v1 keeps parties in memory, expiring 12 h after last activity. A server restart
loses active parties (acceptable for v1; SQLite snapshot is a later upgrade).

### Real-time protocol (Socket.IO, one room per party)

Client → server commands (each acknowledged with `{ok, error?}`):
`join{code, guestToken?, name}`, `hostJoin{code, hostToken}`,
`add{videoId}`, `playNext{videoId}`, `move{itemId, toIndex}`, `remove{itemId}`,
host-only: `skip`, `playbackState{state, positionSec}`, `trackEnded{itemId}`,
`trackError{itemId, code}`, `rotateCode`, `endParty`.

Server → clients: `state{version, nowPlaying, playback, queue}` broadcast after every
change (full snapshot — queues are small; avoids diff bugs). Moves reference the
**item id + target index**, never "the song at index N", so concurrent edits don't
move the wrong song. Push-based, so updates arrive well under 1 s; clients also
re-sync on reconnect.

### Playback (host screen)

- YouTube IFrame Player API. On `ENDED` → host sends `trackEnded`; server pops next
  item into `nowPlaying` and broadcasts; host loads it.
- On player error 100/101/150 → `trackError`; server skips to next and shows a
  "couldn't play" note in history.
- Host broadcasts playback position every ~5 s (and on state change) so guests see a progress bar.
- Wake Lock on start; re-acquire on `visibilitychange`.
- Host screen layout: big now-playing video/artwork, upcoming queue, QR code + party code.
  TV-friendly large text.

### Search

- `GET /api/search?q=` → server calls Data API `search.list` with
  `type=video&videoEmbeddable=true&videoCategoryId=10` (music), then `videos.list`
  for durations. Results cached server-side for 24 h by normalized query.
- Search fires on submit (not per keystroke) to save quota.
- **Paste a YouTube link** fallback: server parses the video id and calls
  `videos.list` (1 unit) — works even when search quota runs out.
- Search is behind a `SearchProvider` interface so the source can be swapped
  (e.g. request a quota increase from Google, or another provider) without touching the UI.
- Rate limit: per guest token, e.g. 10 searches/min.

### Guest screen (mobile-first)

- Top: now playing + progress. Middle: upcoming queue, each row shows title, added-by,
  ▲ ▼ buttons and "⋯" (play next / remove if own). Bottom: search bar + results list
  with "Add" and "Play next" buttons. Toast on success.

### Security

- `hostToken` never sent to guests; host-only commands validated server-side.
- Join attempts rate-limited per IP (brute-forcing 6-char codes).
- HTTPS only (required for Wake Lock and clipboard on mobile).
- YouTube API key lives only on the server.

## Tech stack (my calls)

- TypeScript everywhere; npm workspaces monorepo: `server/`, `client/`, `shared/` (types + protocol).
- Server: Node 20+, Fastify + Socket.IO, `zod` for command validation, Vitest for tests.
- Client: React + Vite, mobile-first CSS, `qrcode` lib for the QR. (Installable PWA: later, not v1.)
- Deploy: single service on Render or Fly.io (both support WebSockets); server also serves the built client.

## Left to the builder

- Exact visual styling, colors, animations.
- Drag-and-drop vs. ▲▼ only on guest screen (▲▼ is the v1 minimum).
- Hosting provider choice between Render/Fly.io.
