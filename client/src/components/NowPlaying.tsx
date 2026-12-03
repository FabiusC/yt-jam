import { useEffect, useMemo, useState } from 'react';
import type { PlaybackState, QueueItem } from '@yt-jam/shared';
import { formatDuration } from '../lib/format';

interface Props { item: QueueItem | null; playback: PlaybackState; serverNow: number }

export default function NowPlaying({ item, playback, serverNow }: Props) {
  // Local clock reading when this snapshot arrived; only differences are used, so skew does not matter.
  const receivedAt = useMemo(() => Date.now(), [playback.state, playback.positionSec, playback.updatedAt, serverNow]);
  const [, setTick] = useState(0);
  const playing = item !== null && playback.state === 'playing';

  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [playing]);

  if (!item) return <section className="now-playing"><p className="muted">Nothing playing</p></section>;

  const age = playing ? (serverNow - playback.updatedAt + Date.now() - receivedAt) / 1000 : 0;
  const position = Math.min(item.durationSec || Infinity, Math.max(0, playback.positionSec + age));

  return (
    <section className="now-playing" aria-label="Now playing">
      <img src={item.thumbnail} alt="" />
      <div className="grow">
        <h2 data-testid="now-playing-title">{item.title}</h2>
        <p className="muted">{item.channel} · added by {item.addedByName}</p>
        <progress aria-label="Song progress" max={item.durationSec || 1} value={position} />
        <p className="muted time">
          <span data-testid="elapsed">{formatDuration(position)}</span> / {formatDuration(item.durationSec)}
          {playback.state === 'paused' && ' · paused'}
        </p>
      </div>
    </section>
  );
}
