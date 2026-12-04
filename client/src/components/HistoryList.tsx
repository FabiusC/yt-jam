import type { QueueItem } from '@yt-jam/shared';
import { artistName } from '../lib/artist';
import Icon from './Icon';

interface Props { items: QueueItem[]; onReplay: (itemId: string) => void }

/** Songs already played or skipped this party, newest first. Failed ones are reported elsewhere. */
export default function HistoryList({ items, onReplay }: Props) {
  const played = items.filter((i) => !i.failed);
  if (played.length === 0) return null;
  return (
    <ul className="rows history">
      {played.map((it) => (
        <li key={it.id}>
          <img src={it.thumbnail} alt="" loading="lazy" />
          <div className="grow">
            <p className="title" data-testid="history-title">{it.title}</p>
            <p className="muted small line">{artistName(it)} · added by {it.addedByName}</p>
          </div>
          <button className="ghost" aria-label={`Play again next: ${it.title}`} onClick={() => onReplay(it.id)}><Icon name="playNext" /></button>
        </li>
      ))}
    </ul>
  );
}
