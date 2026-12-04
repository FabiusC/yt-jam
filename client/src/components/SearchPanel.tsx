import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { Ack, VideoInfo } from '@yt-jam/shared';
import { useToast } from '../hooks/useToast';
import { formatDuration } from '../lib/format';
import { KIND_LABEL } from '../lib/kind';
import { errorMessage } from '../lib/messages';
import Icon from './Icon';

interface Props {
  authHeaders: { 'x-party-code': string; 'x-token': string };
  onAdd: (v: VideoInfo) => Promise<Ack>;
  onPlayNext: (v: VideoInfo) => Promise<Ack>;
  /** Shown above the search bar while there are no results. */
  children?: ReactNode;
  /** A message from outside the search, shown where its own are. */
  notice?: string;
  onSearch?: () => void;
}

export default function SearchPanel({ authHeaders, onAdd, onPlayNext, children, notice, onSearch }: Props) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<VideoInfo[] | null>(null);
  const [error, setError] = useState('');
  const [searching, setSearching] = useState(false);
  const [sending, setSending] = useState('');
  const [toast, showToast] = useToast();
  const latest = useRef(0);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (query.trim()) void search(query.trim());
  }

  async function search(q: string) {
    const seq = ++latest.current;
    onSearch?.();
    setSearching(true);
    setError('');
    let found: VideoInfo[] | null = null;
    let failure = '';
    try {
      const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`, { headers: authHeaders });
      const body = await res.json();
      if (res.ok) found = body as VideoInfo[];
      else failure = errorMessage(body?.error);
    } catch {
      failure = errorMessage();
    }
    if (seq !== latest.current) return;
    setResults(found);
    setError(failure);
    setSearching(false);
  }

  async function send(v: VideoInfo, action: (v: VideoInfo) => Promise<Ack>) {
    setSending(v.videoId);
    const ack = await action(v);
    setSending('');
    showToast(ack.ok ? 'Added!' : errorMessage(ack.error));
  }

  const songs = results?.filter((v) => v.kind !== 'video') ?? [];
  const clips = results?.filter((v) => v.kind === 'video') ?? [];
  const row = (v: VideoInfo) => (
    <li key={v.videoId} data-testid="result">
      <img src={v.thumbnail} alt="" />
      <div className="grow">
        <p className="title">{v.title}</p>
        <p className="muted small">{v.channel} · {formatDuration(v.durationSec)}</p>
        {v.kind && KIND_LABEL[v.kind] && <span className={v.kind === 'video' ? 'badge clip' : 'badge'}>{KIND_LABEL[v.kind]}</span>}
      </div>
      <div className="actions">
        <button className="ghost" aria-label="Play next" title="Play next" disabled={sending === v.videoId} onClick={() => send(v, onPlayNext)}><Icon name="playNext" /></button>
        <button className="ghost" aria-label="Add" title="Add to the queue" disabled={sending === v.videoId} onClick={() => send(v, onAdd)}><Icon name="add" /></button>
      </div>
    </li>
  );

  return (
    <div className="search">
      <div className="browse">
      {results ? (
        <div className="results">
          <button className="close" onClick={() => setResults(null)}>Close results</button>
          {results.length === 0 && <p className="muted">No songs found.</p>}
          {songs.length > 0 && <ul>{songs.map(row)}</ul>}
          {clips.length > 0 && (
            <>
              {songs.length > 0 && <h2>Video clips</h2>}
              <ul>{clips.map(row)}</ul>
            </>
          )}
        </div>
      ) : children}
      </div>
      <div className="dock">
      {error && <p role="alert" className="error">{error}</p>}
      <p role="status" className={toast || notice ? 'toast' : 'toast hidden'}>{toast || notice}</p>
      <form role="search" className="searchbar" onSubmit={submit}>
        <input
          type="search"
          aria-label="Search songs"
          placeholder="Search songs or paste a YouTube link"
          enterKeyHint="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button type="submit" disabled={searching}>Search</button>
      </form>
      </div>
    </div>
  );
}
