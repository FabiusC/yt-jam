import { EV, type Ack, type VideoInfo } from '@yt-jam/shared';
import { errorMessage } from '../lib/messages';
import { emitAck } from '../lib/socket';

/** Commands shared by the host and guest screens. `notify` shows a short message. */
export function useQueueActions(notify: (text: string) => void) {
  const run = async (event: string, payload?: unknown): Promise<Ack> => {
    const res = await (payload === undefined ? emitAck(event) : emitAck(event, payload));
    if (!res.ok) notify(errorMessage(res.error));
    return res;
  };
  return {
    run,
    onMove: (itemId: string, toIndex: number) => void run(EV.move, { itemId, toIndex }),
    onRemove: (itemId: string) => void run(EV.remove, { itemId }),
    onReplay: (itemId: string) => void run(EV.replay, { itemId }),
    // SearchPanel reports the outcome of these itself.
    add: (v: VideoInfo) => emitAck(EV.add, { videoId: v.videoId }),
    playNext: (v: VideoInfo) => emitAck(EV.playNext, { videoId: v.videoId }),
  };
}
