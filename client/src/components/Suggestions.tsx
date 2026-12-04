import { useEffect, useRef, useState } from 'react';
import type { Ack, VideoInfo } from '@yt-jam/shared';
import { useToast } from '../hooks/useToast';
import { formatDuration } from '../lib/format';
import { errorMessage } from '../lib/messages';
import Icon from './Icon';

interface Props {
  /** The party song whose artist is shown. */
  itemId: string;
  artist: string;
  /** Changes when the party's songs change, so what was just added drops out of the list. */
  songs: string;
  authHeaders: { 'x-party-code': string; 'x-token': string };
  onAdd: (v: VideoInfo) => Promise<Ack>;
  onPlayNext: (v: VideoInfo) => Promise<Ack>;
}

export default function Suggestions({ itemId, artist, songs, authHeaders, onAdd, onPlayNext }: Props) {
  const [found, setFound] = useState<{ itemId: string; list: VideoInfo[]; error: string } | null>(null);
  const [toast, showToast] = useToast();
  const headers = useRef(authHeaders);
  headers.current = authHeaders;

  useEffect(() => {
    let alive = true;
    (async () => {
      let list: VideoInfo[] = [];
      let error = '';
      try {
        const res = await fetch(`/api/suggestions?item=${encodeURIComponent(itemId)}`, { headers: headers.current });
        const body = await res.json();
        if (res.ok) list = body as VideoInfo[];
        else error = errorMessage(body?.error);
      } catch {
        error = errorMessage();
      }
      if (alive) setFound({ itemId, list, error });
    })();
    return () => { alive = false; };
  }, [itemId, songs]);

  const send = async (v: VideoInfo, action: (v: VideoInfo) => Promise<Ack>) => {
    const ack = await action(v);
    showToast(ack.ok ? 'Added!' : errorMessage(ack.error));
  };
  const current = found?.itemId === itemId ? found : null;

  return (
    <section className="suggestions">
      <h2>More from {artist}</h2>
      {!current && <p className="muted pad">Looking…</p>}
      {current?.error && <p role="alert" className="error pad">{current.error}</p>}
      {current && !current.error && current.list.length === 0 && (
        <p className="muted pad">No suggestions for this artist yet. Searching for them helps find some.</p>
      )}
      {current && current.list.length > 0 && (
        <ul className="related">
          {current.list.map((v) => (
            <li key={v.videoId} data-testid="suggestion">
              <img src={v.thumbnail} alt="" loading="lazy" />
              <div className="grow">
                <p className="title">{v.title}</p>
                <p className="muted small line">{v.kind === 'video' ? 'Video clip' : v.channel} · {formatDuration(v.durationSec)}</p>
              </div>
              <button className="ghost" aria-label={`Play ${v.title} next`} onClick={() => void send(v, onPlayNext)}><Icon name="playNext" /></button>
              <button className="ghost" aria-label={`Add ${v.title}`} onClick={() => void send(v, onAdd)}><Icon name="add" /></button>
            </li>
          ))}
        </ul>
      )}
      <p role="status" className={toast ? 'toast' : 'toast hidden'}>{toast}</p>
    </section>
  );
}
