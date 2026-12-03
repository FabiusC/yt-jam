import { useEffect, useRef, useState } from 'react';
import { EV, type Ack, type ErrorCode, type PartyState } from '@yt-jam/shared';
import { socket } from '../lib/socket';

// Failed joins worth repeating by themselves, and how long to wait first.
const RETRY_MS: Partial<Record<ErrorCode, number>> = { INVALID: 3000, RATE_LIMITED: 15000 };

export function applyState(current: PartyState | null, next: PartyState): PartyState {
  return current && next.version <= current.version ? current : next;
}

/**
 * Keeps a live copy of the party state. `rejoin` authenticates this socket; it runs
 * on mount, after every reconnect, and again if the server did not answer in time or asked it to slow down.
 */
export function useParty(rejoin: () => Promise<Ack<{ state: PartyState }>>) {
  const [state, setState] = useState<PartyState | null>(null);
  const [ended, setEnded] = useState(false);
  const [connected, setConnected] = useState(socket.connected);
  const rejoinRef = useRef(rejoin);
  rejoinRef.current = rejoin;

  useEffect(() => {
    let alive = true;
    let over = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const apply = (next: PartyState) => setState((cur) => applyState(cur, next));

    const join = async () => {
      clearTimeout(retry);
      if (over) return;
      const res = await rejoinRef.current();
      if (!alive) return;
      if (res.ok) apply(res.state);
      else if (RETRY_MS[res.error] && socket.connected) retry = setTimeout(join, RETRY_MS[res.error]);
    };
    const onConnect = () => { setConnected(true); void join(); };
    const onDisconnect = () => { setConnected(false); clearTimeout(retry); };
    const onEnded = () => { over = true; setEnded(true); };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on(EV.state, apply);
    socket.on(EV.partyEnded, onEnded);
    if (socket.connected) onConnect();
    else socket.connect();

    return () => {
      alive = false;
      clearTimeout(retry);
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off(EV.state, apply);
      socket.off(EV.partyEnded, onEnded);
      // Leaving the screen drops this socket's party membership on the server.
      socket.disconnect();
    };
  }, []);

  return { state, ended, connected };
}
