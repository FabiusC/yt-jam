import { useState, type ReactNode } from 'react';
import type { PartyState, QueueItem } from '@yt-jam/shared';
import type { useQueueActions } from '../hooks/useQueueActions';
import { artistName } from '../lib/artist';
import { formatDuration } from '../lib/format';
import HistoryList from './HistoryList';
import QueueList from './QueueList';
import SearchPanel from './SearchPanel';
import Suggestions from './Suggestions';

interface Props {
  state: PartyState;
  myId: string;
  canRemoveAll: boolean;
  authHeaders: { 'x-party-code': string; 'x-token': string };
  actions: ReturnType<typeof useQueueActions>;
  /** A message from outside the panel, shown above the search bar. */
  notice?: string;
  /** Shown under the queue. */
  footer?: ReactNode;
  /** Shown beside the party code. */
  invite?: ReactNode;
  /** The big player shows the queue alone. */
  queueOnly?: boolean;
  onSearch?: () => void;
}

type Slot = 'queue' | 'previous' | 'playing' | 'next';

/** The music panel: the queue and an artist tab for the previous, current and next song, over the search bar. */
export default function Jukebox({ state, myId, canRemoveAll, authHeaders, actions, notice, footer, invite, queueOnly, onSearch }: Props) {
  const [tab, setTab] = useState<Slot>('queue');
  const [showPlayed, setShowPlayed] = useState(false);
  const played = state.history.filter((i) => !i.failed);
  const seeds: Record<Exclude<Slot, 'queue'>, QueueItem | undefined> = {
    previous: played[0], playing: state.nowPlaying ?? undefined, next: state.queue[0],
  };
  const open: Slot = queueOnly || tab === 'queue' || !seeds[tab] ? 'queue' : tab;
  const seed = open === 'queue' ? undefined : seeds[open];
  const songs = [state.nowPlaying, ...state.queue].map((i) => i?.videoId).join(',');

  const tabButton = (slot: Slot, hint: string, label: string, disabled = false) => (
    <button role="tab" aria-selected={open === slot} disabled={disabled} onClick={() => setTab(slot)}>
      <span className="hint">{hint}</span><span className="line">{label}</span>
    </button>
  );
  const artistTab = (slot: Exclude<Slot, 'queue'>, hint: string) => {
    const s = seeds[slot];
    return tabButton(slot, hint, s ? artistName(s) : 'None yet', !s);
  };
  const now = state.nowPlaying;

  return (
    <div className="jukebox">
      <SearchPanel authHeaders={authHeaders} onAdd={actions.add} onPlayNext={actions.playNext} notice={notice} onSearch={onSearch}>
        {!queueOnly && (
          <div className="tabs" role="tablist">
            {tabButton('queue', 'Queue', 'Up next')}
            {artistTab('previous', 'Previous')}
            {artistTab('playing', 'Playing')}
            {artistTab('next', 'Next')}
          </div>
        )}
        {seed ? (
          <Suggestions itemId={seed.id} artist={artistName(seed)} songs={songs} authHeaders={authHeaders}
            onAdd={actions.add} onPlayNext={actions.playNext} />
        ) : (
          <>
            <div className="from">
              <div><p className="muted small">Playing from</p><p className="title">Party {state.code}</p></div>
              {invite}
            </div>
            <div className="chips">
              <button aria-pressed={!showPlayed} onClick={() => setShowPlayed(false)}>Up next</button>
              <button aria-pressed={showPlayed} onClick={() => setShowPlayed(true)}>Played ({played.length})</button>
            </div>
            {showPlayed ? (
              played.length ? <HistoryList items={state.history} onReplay={actions.onReplay} /> : <p className="muted empty">Nothing has played yet.</p>
            ) : (
              <>
                {now && (
                  <div className="current">
                    <img src={now.thumbnail} alt="" />
                    <div className="grow"><p className="title">{now.title}</p><p className="muted small line">{artistName(now)} · {formatDuration(now.durationSec)}</p></div>
                    <span className="small">Playing</span>
                  </div>
                )}
                <QueueList items={state.queue} myId={myId} canRemoveAll={canRemoveAll} onMove={actions.onMove} onRemove={actions.onRemove} />
              </>
            )}
            {footer}
          </>
        )}
      </SearchPanel>
    </div>
  );
}
