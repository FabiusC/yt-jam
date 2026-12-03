import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { EV, type ErrorCode, type PartyState } from '@yt-jam/shared';
import JoinQr from '../components/JoinQr';
import NowPlaying from '../components/NowPlaying';
import QueueList from '../components/QueueList';
import SearchPanel from '../components/SearchPanel';
import { useFollowCode } from '../hooks/useFollowCode';
import { useParty } from '../hooks/useParty';
import { useQueueActions } from '../hooks/useQueueActions';
import { useToast } from '../hooks/useToast';
import { emitAck } from '../lib/socket';
import { storage } from '../lib/storage';
import { createPlayer, type Player } from '../player';
import { keepAwake } from '../player/wakeLock';
import { nextPlayerAction } from './hostSync';

const REPORT_EVERY_MS = 5000;
const RESEND_MS = 2000;
const STALL_MS = 3000;

function Notice({ text }: { text: string }) {
  return (
    <main className="screen center">
      <p>{text}</p>
      <Link to="/">Back to home</Link>
    </main>
  );
}

export default function Host() {
  const code = useParams().code!.toUpperCase();
  const [token] = useState(() => storage.getHost(code));
  if (!token) return <Notice text={`This device isn't the host of party ${code}.`} />;
  return <HostParty urlCode={code} token={token} />;
}

function HostParty({ urlCode, token }: { urlCode: string; token: string }) {
  const codeRef = useRef(urlCode);
  const [joinError, setJoinError] = useState<ErrorCode | null>(null);
  const { state, ended, connected } = useParty(async () => {
    const res = await emitAck<{ state: PartyState }>(EV.hostJoin, { code: codeRef.current, hostToken: token });
    setJoinError(res.ok ? null : res.error);
    return res;
  });
  if (state) codeRef.current = state.code;
  useFollowCode('host', urlCode, state?.code, (code) => storage.setHost(code, token));

  if (ended) return <Notice text="The party has ended." />;
  if (joinError === 'PARTY_NOT_FOUND') return <Notice text="This party has ended or no longer exists." />;
  if (joinError === 'FORBIDDEN') return <Notice text={`This device isn't the host of party ${codeRef.current}.`} />;

  return <Stage state={state} connected={connected} token={token} rateLimited={joinError === 'RATE_LIMITED'} />;
}

/** The party screen; the start overlay covers it until the host taps "Start party". */
function Stage({ state, connected, token, rateLimited }: { state: PartyState | null; connected: boolean; token: string; rateLimited: boolean }) {
  const [started, setStarted] = useState(false);
  const [stalled, setStalled] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const [player, setPlayer] = useState<Player | null>(null);
  const [playerFailed, setPlayerFailed] = useState(false);
  const [toast, showToast] = useToast();
  const actions = useQueueActions(showToast);
  const stateRef = useRef(state);
  stateRef.current = state;
  const loadedRef = useRef<string | null>(null);
  const playingRef = useRef(false);

  useEffect(() => {
    let alive = true;
    let current: Player | null = null;
    const resends = new Set<ReturnType<typeof setTimeout>>();

    const reportPlayback = (p: Player, playback: 'playing' | 'paused') => {
      const loaded = loadedRef.current;
      if (!alive || !loaded || stateRef.current?.nowPlaying?.id !== loaded) return;
      void emitAck(EV.playback, { state: playback, positionSec: Math.max(0, p.getPositionSec()) });
    };
    // A lost "track ended" would stall the party, so resend until the server answers or the song changes.
    const reportFinished = async (event: string, payload: { itemId: string; code?: number }) => {
      const res = await emitAck(event, payload);
      if (res.ok || (res.error !== 'INVALID' && res.error !== 'FORBIDDEN')) return;
      if (!alive || loadedRef.current !== payload.itemId) return;
      const t = setTimeout(() => {
        resends.delete(t);
        void reportFinished(event, payload);
      }, RESEND_MS);
      resends.add(t);
    };

    const awake = keepAwake();
    createPlayer(box.current!).then((p) => {
      if (!alive) return;
      current = p;
      p.on('playing', () => { playingRef.current = true; setStalled(false); reportPlayback(p, 'playing'); });
      p.on('paused', () => { playingRef.current = false; reportPlayback(p, 'paused'); });
      p.on('ended', () => {
        playingRef.current = false;
        if (loadedRef.current) void reportFinished(EV.trackEnded, { itemId: loadedRef.current });
      });
      p.on('error', (code) => {
        playingRef.current = false;
        if (loadedRef.current) void reportFinished(EV.trackError, { itemId: loadedRef.current, code });
      });
      setPlayer(p);
    }).catch(() => { if (alive) setPlayerFailed(true); });

    const heartbeat = setInterval(() => {
      if (current && playingRef.current) reportPlayback(current, 'playing');
    }, REPORT_EVERY_MS);

    return () => {
      alive = false;
      clearInterval(heartbeat);
      resends.forEach(clearTimeout);
      loadedRef.current = null;
      playingRef.current = false;
      current?.pause();
      void awake.then((release) => release());
    };
  }, []);

  const sync = (player: Player, state: PartyState) => {
    const action = nextPlayerAction(loadedRef.current, state);
    if (action.kind === 'load') {
      const resumePaused = loadedRef.current === null && state.playback.state === 'paused';
      loadedRef.current = action.itemId;
      playingRef.current = false;
      player.load(action.videoId, action.startSec);
      if (resumePaused) player.pause();
    } else if (action.kind === 'stop' && loadedRef.current !== null) {
      loadedRef.current = null;
      playingRef.current = false;
      player.pause();
    }
  };

  useEffect(() => {
    if (started && player && state) sync(player, state);
  }, [started, player, state]);

  // Phones may refuse to start audio on their own; point the host at the video, where a tap always works.
  const nowId = state?.nowPlaying?.id;
  const shouldPlay = started && !!player && state?.playback.state === 'playing';
  useEffect(() => {
    setStalled(false);
    if (!shouldPlay) return;
    const t = setTimeout(() => { if (!playingRef.current) setStalled(true); }, STALL_MS);
    return () => clearTimeout(t);
  }, [nowId, shouldPlay]);

  // Load synchronously: mobile browsers only allow audio that starts inside the tap itself.
  const start = () => {
    if (player && state) sync(player, state);
    setStarted(true);
  };

  const rotate = async () => {
    if (!window.confirm('Make a new party code? The old code stops working for new guests.')) return;
    const res = await actions.run(EV.rotateCode);
    if (res.ok) storage.setHost((res as unknown as { code: string }).code, token);
  };
  const end = () => {
    if (window.confirm('End the party for everyone?')) void actions.run(EV.endParty);
  };
  const failed = state?.history.filter((i) => i.failed).slice(0, 3) ?? [];

  return (
    <main className="host">
      {!started && (
        <div className="start-overlay screen center">
          <h1>YT Jam</h1>
          <button className="primary big" disabled={!playerFailed && (!player || !state)} onClick={start}>Start party</button>
          <p className="muted">Make sure you're signed in to YouTube Premium in this browser for ad-free music.</p>
          <p className="muted">Keep this page open and on screen while the party plays.</p>
          {rateLimited && <p role="alert" className="error">Too many tries — wait a minute, then refresh.</p>}
        </div>
      )}
      <div className="host-stage">
        {!connected && <p role="status" className="banner">Reconnecting…</p>}
        <div className={state && !state.nowPlaying ? 'player idle' : 'player'}><div ref={box} className="player-box" /></div>
        {stalled && <p role="status" className="banner">If the music doesn't start, tap the video.</p>}
        {playerFailed && <p role="alert" className="error">The YouTube player didn't load. Check your connection and refresh.</p>}
        {state ? <NowPlaying item={state.nowPlaying} playback={state.playback} serverNow={state.serverNow} /> : <p className="muted">Connecting…</p>}
        <div className="controls">
          <button
            aria-label="Play or pause"
            disabled={!player || !state?.nowPlaying}
            onClick={() => (playingRef.current ? player?.pause() : player?.play())}
          >⏯</button>
          <button disabled={!state?.nowPlaying} onClick={() => void actions.run(EV.skip)}><span aria-hidden="true">⏭ </span>Skip</button>
          <button onClick={() => void rotate()}>New code</button>
          <button onClick={end}>End party</button>
        </div>
        {state && <JoinQr code={state.code} />}
      </div>
      {state && (
        <div className="host-side">
          <SearchPanel authHeaders={{ 'x-party-code': state.code, 'x-token': token }} onAdd={actions.add} onPlayNext={actions.playNext} />
          <p role="status" className={toast ? 'toast' : 'toast hidden'}>{toast}</p>
          <h2>Up next</h2>
          <QueueList items={state.queue} myId="host" canRemoveAll onMove={actions.onMove} onRemove={actions.onRemove} />
          {failed.map((i) => <p key={i.id} className="muted small">Couldn't play: {i.title}</p>)}
        </div>
      )}
    </main>
  );
}
