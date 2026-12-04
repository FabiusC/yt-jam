import { useEffect, useState } from 'react';
import {
  closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors, type DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { QueueItem } from '@yt-jam/shared';
import { artistName } from '../lib/artist';
import { formatDuration } from '../lib/format';
import Icon from './Icon';

interface Props {
  items: QueueItem[];
  myId: string | 'host';
  canRemoveAll: boolean;
  onMove: (itemId: string, toIndex: number) => void;
  onRemove: (itemId: string) => void;
}

/** The position a dragged song should take when dropped on `overId`, or null when nothing moves. */
export function dropIndex(items: QueueItem[], activeId: string, overId: string | null): number | null {
  const to = items.findIndex((i) => i.id === overId);
  return to < 0 || activeId === overId ? null : to;
}

export default function QueueList({ items, myId, canRemoveAll, onMove, onRemove }: Props) {
  // Shows the dropped order at once; the next list from the server replaces it.
  const [shown, setShown] = useState(items);
  useEffect(() => setShown(items), [items]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  if (items.length === 0) {
    return <p className="muted empty">Nothing queued yet. Search for a song to get the party going.</p>;
  }

  function drop({ active, over }: DragEndEvent) {
    const id = String(active.id);
    const to = dropIndex(shown, id, over ? String(over.id) : null);
    if (to === null) return;
    setShown(arrayMove(shown, shown.findIndex((i) => i.id === id), to));
    onMove(id, to);
  }

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={drop}>
      <SortableContext items={shown.map((i) => i.id)} strategy={verticalListSortingStrategy}>
        <ol className="rows queue">
          {shown.map((it, i) => (
            <Row key={it.id} item={it} first={i === 0} canRemove={canRemoveAll || it.addedById === myId}
              onMove={onMove} onRemove={onRemove} />
          ))}
        </ol>
      </SortableContext>
    </DndContext>
  );
}

interface RowProps {
  item: QueueItem; first: boolean; canRemove: boolean;
  onMove: Props['onMove']; onRemove: Props['onRemove'];
}

function Row({ item, first, canRemove, onMove, onRemove }: RowProps) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id: item.id });
  return (
    <li
      ref={setNodeRef}
      data-testid="queue-item"
      className={isDragging ? 'dragging' : undefined}
      style={{ transform: CSS.Translate.toString(transform), transition }}
    >
      <img src={item.thumbnail} alt="" loading="lazy" draggable={false} />
      <div className="grow">
        <p className="title" data-testid="queue-title">{item.title}</p>
        <p className="muted small line">{item.kind === 'video' && 'Video clip · '}{artistName(item)} · {formatDuration(item.durationSec)} · added by {item.addedByName}</p>
      </div>
      <div className="queue-actions">
        <button className="ghost" aria-label={`Play next: ${item.title}`} title="Play next" disabled={first} onClick={() => onMove(item.id, 0)}><Icon name="playNext" /></button>
        {canRemove && <button className="ghost" aria-label={`Remove ${item.title}`} onClick={() => onRemove(item.id)}><Icon name="remove" /></button>}
        {/* Only the handle starts a drag, so swiping elsewhere on the row still scrolls the list. */}
        <button type="button" className="ghost drag-handle" ref={setActivatorNodeRef} {...attributes} {...listeners}
          aria-label={`Drag to reorder ${item.title}`}><Icon name="drag" /></button>
      </div>
    </li>
  );
}
