import type { QueueItem } from '@yt-jam/shared';

interface Props {
  items: QueueItem[];
  myId: string | 'host';
  canRemoveAll: boolean;
  onMove: (itemId: string, toIndex: number) => void;
  onRemove: (itemId: string) => void;
}

export default function QueueList({ items, myId, canRemoveAll, onMove, onRemove }: Props) {
  if (items.length === 0) {
    return <p className="muted empty">Nothing queued yet. Search for a song to get the party going.</p>;
  }
  return (
    <ol className="queue">
      {items.map((it, i) => (
        <li key={it.id} data-testid="queue-item">
          <img src={it.thumbnail} alt="" loading="lazy" />
          <div className="grow">
            <p className="title" data-testid="queue-title">{it.title}</p>
            <p className="muted small">added by {it.addedByName}</p>
          </div>
          <button aria-label={`Play next: ${it.title}`} title="Play next" disabled={i === 0} onClick={() => onMove(it.id, 0)}>⤒</button>
          <button aria-label={`Move up ${it.title}`} disabled={i === 0} onClick={() => onMove(it.id, i - 1)}>▲</button>
          <button aria-label={`Move down ${it.title}`} disabled={i === items.length - 1} onClick={() => onMove(it.id, i + 1)}>▼</button>
          {(canRemoveAll || it.addedById === myId) && (
            <button aria-label={`Remove ${it.title}`} onClick={() => onRemove(it.id)}>✕</button>
          )}
        </li>
      ))}
    </ol>
  );
}
