import { io } from 'socket.io-client';
import type { Ack } from '@yt-jam/shared';

/** One socket per tab; useParty connects it while a party screen is mounted. */
export const socket = io({ autoConnect: false });

const ACK_TIMEOUT_MS = 5000;

export function emitAck<T = {}>(event: string, payload: unknown = {}): Promise<Ack<T>> {
  return new Promise((resolve) => {
    socket.timeout(ACK_TIMEOUT_MS).emit(event, payload, (err: Error | null, res: Ack<T>) => {
      resolve(err || !res ? { ok: false, error: 'INVALID' } : res);
    });
  });
}
