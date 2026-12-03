import { vi } from 'vitest';

type Cb = (arg?: unknown) => void;
const handlers = new Map<string, Set<Cb>>();

export const emitAck = vi.fn();
export const socket = {
  connected: true,
  on(ev: string, cb: Cb) {
    if (!handlers.has(ev)) handlers.set(ev, new Set());
    handlers.get(ev)!.add(cb);
  },
  off(ev: string, cb: Cb) { handlers.get(ev)?.delete(cb); },
  connect: vi.fn(),
  disconnect: vi.fn(),
};
/** Simulates the server pushing an event to this tab. */
export const fire = (ev: string, arg?: unknown) => handlers.get(ev)?.forEach((cb) => cb(arg));
export const resetSocket = () => { handlers.clear(); emitAck.mockReset(); socket.connected = true; };
