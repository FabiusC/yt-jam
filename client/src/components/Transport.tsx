import { EV, type QueueItem } from '@yt-jam/shared';
import Icon from './Icon';

interface Props {
  nowPlaying: QueueItem | null;
  history: QueueItem[];
  run: (event: string, payload: { itemId: string | null }) => void;
}

/** Previous / restart / skip. Each names the song it acts on, so two people tapping at once move only one step. */
export default function Transport({ nowPlaying, history, run }: Props) {
  const itemId = nowPlaying?.id ?? null;
  return (
    <>
      <button className="ghost" aria-label="Previous song" disabled={!history.some((i) => !i.failed)} onClick={() => run(EV.previous, { itemId })}><Icon name="previous" /></button>
      <button className="ghost restart" aria-label="Restart song" disabled={!nowPlaying} onClick={() => run(EV.restart, { itemId })}><Icon name="restart" /></button>
      <button className="ghost" aria-label="Skip song" disabled={!nowPlaying} onClick={() => run(EV.skip, { itemId })}><Icon name="skip" /></button>
    </>
  );
}
