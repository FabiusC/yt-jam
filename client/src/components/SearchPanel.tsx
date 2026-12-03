import { useRef, useState, type FormEvent } from 'react';
import type { Ack, VideoInfo } from '@yt-jam/shared';
import { useToast } from '../hooks/useToast';
import { formatDuration } from '../lib/format';
import { errorMessage } from '../lib/messages';

interface Props {
  authHeaders: { 'x-party-code': string; 'x-token': string };
  onAdd: (v: VideoInfo) => Promise<Ack>;
  onPlayNext: (v: VideoInfo) => Promise<Ack>;
}

export default function SearchPanel({ authHeaders, onAdd, onPlayNext }: Props) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<VideoInfo[] | null>(null);
  const [error, setError] = useState('');
  const [searching, setSearching] = useState(false);
  const [sending, setSending] = useState('');
  const [toast, showToast] = useToast();
  const latest = useRef(0);

  async function search(e: FormEvent) {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;
    const seq = ++latest.current;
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

  return (
    <div className="search">
      {results && (
        <div className="results">
          <button className="close" onClick={() => setResults(null)}>Close results</button>
          {results.length === 0 && <p className="muted">No songs found.</p>}
          <ul>
            {results.map((v) => (
              <li key={v.videoId} data-testid="result">
                <img src={v.thumbnail} alt="" />
                <div className="grow">
                  <p className="title">{v.title}</p>
                  <p className="muted small">{v.channel} · {formatDuration(v.durationSec)}</p>
                </div>
                <div className="actions">
                  <button className="primary" disabled={sending === v.videoId} onClick={() => send(v, onAdd)}>Add</button>
                  <button disabled={sending === v.videoId} onClick={() => send(v, onPlayNext)}>Play next</button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
      {error && <p role="alert" className="error">{error}</p>}
      <p role="status" className={toast ? 'toast' : 'toast hidden'}>{toast}</p>
      <form role="search" className="searchbar" onSubmit={search}>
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
  );
}
