import { randomUUID } from 'node:crypto';
import type { Server, Socket } from 'socket.io';
import type { z } from 'zod';
import {
  EV, HostJoinCmd, ItemCmd, JoinCmd, MoveCmd, PlaybackCmd, PreviousCmd, TrackErrorCmd, VideoCmd,
  type Ack, type ErrorCode, type VideoInfo,
} from '@yt-jam/shared';
import { clientIp } from '../clientIp.js';
import { generateToken } from '../party/codes.js';
import {
  addSong, advance, moveItem, playNext, previous, removeItem, replay, restart, setPlayback, toState,
  type Actor, type Guest, type OpResult, type Party,
} from '../party/party.js';
import type { PartyStore } from '../party/store.js';
import type { RateLimiter } from '../rateLimit.js';
import type { SearchProvider } from '../search/types.js';

const MAX_QUEUE = 500;
const MAX_GUESTS = 200;

export interface SocketDeps {
  store: PartyStore;
  provider: SearchProvider;
  now: () => number;
  /** Counts failed join/hostJoin attempts per IP. */
  joinLimiter: RateLimiter;
  /** Counts failed video lookups per IP; successful adds are unlimited. */
  lookupLimiter: RateLimiter;
}

interface SocketData { partyId?: string; actor?: Actor }

type Reply = Ack<Record<string, unknown>>;
type Session = { party: Party; actor: Actor };

const fail = (error: ErrorCode): { ok: false; error: ErrorCode } => ({ ok: false, error });

/** Tells everyone in the party that it is over and forgets it. */
export function closeParty(io: Server, store: PartyStore, party: Party): void {
  io.to(party.id).emit(EV.partyEnded);
  io.in(party.id).socketsLeave(party.id);
  store.end(party);
}

export function registerSocketHandlers(io: Server, deps: SocketDeps): void {
  const { store, provider, now, joinLimiter, lookupLimiter } = deps;

  const broadcast = (party: Party) => io.to(party.id).emit(EV.state, toState(party, now()));

  io.on('connection', (socket) => {
    const data = socket.data as SocketData;
    const ip = clientIp(socket.handshake.headers, socket.handshake.address);

    /** Registers an event; tolerates a missing payload or ack, and never lets a handler throw. */
    const on = (event: string, handler: (payload: unknown) => Reply | Promise<Reply>) => {
      socket.on(event, async (...args: unknown[]) => {
        const last = args[args.length - 1];
        const ack = typeof last === 'function' ? (args.pop() as (r: Reply) => void) : () => {};
        try {
          ack(await handler(args[0]));
        } catch (err) {
          console.error(`socket event ${event} failed`, err);
          ack(fail('INVALID'));
        }
      });
    };

    const enter = (party: Party, actor: Actor) => {
      if (data.partyId && data.partyId !== party.id) void socket.leave(data.partyId);
      void socket.join(party.id);
      data.partyId = party.id;
      data.actor = actor;
      party.lastActivity = now();
    };

    /** join / hostJoin: only failures count against the IP, so a party behind one NAT is not locked out. */
    const onJoin = <S extends z.ZodTypeAny>(event: string, schema: S, handler: (cmd: z.infer<S>) => Reply) => {
      on(event, (payload) => {
        if (joinLimiter.isLimited(ip, now())) return fail('RATE_LIMITED');
        const cmd = schema.safeParse(payload);
        if (!cmd.success) return fail('INVALID');
        const reply = handler(cmd.data);
        if (!reply.ok) joinLimiter.record(ip, now());
        return reply;
      });
    };

    onJoin(EV.join, JoinCmd, ({ code, name, guestToken }) => {
      const party = store.findByCode(code);
      if (!party) return fail('PARTY_NOT_FOUND');
      let guest: Guest | undefined = guestToken ? party.guests.get(guestToken) : undefined;
      if (guest) {
        guest.name = name;
      } else {
        if (party.guests.size >= MAX_GUESTS) return fail('PARTY_FULL');
        guest = { id: randomUUID(), token: generateToken(), name };
        party.guests.set(guest.token, guest);
      }
      enter(party, { kind: 'guest', guest });
      return { ok: true, guestId: guest.id, guestToken: guest.token, name: guest.name, state: toState(party, now()) };
    });

    onJoin(EV.hostJoin, HostJoinCmd, ({ code, hostToken }) => {
      const party = store.findByCode(code);
      if (!party) return fail('PARTY_NOT_FOUND');
      if (hostToken !== party.hostToken) return fail('FORBIDDEN');
      enter(party, { kind: 'host' });
      return { ok: true, state: toState(party, now()) };
    });

    const session = (hostOnly: boolean): Session | ErrorCode => {
      if (!data.partyId || !data.actor) return 'FORBIDDEN';
      const party = store.findById(data.partyId);
      if (!party) return 'PARTY_NOT_FOUND';
      if (hostOnly && data.actor.kind !== 'host') return 'FORBIDDEN';
      return { party, actor: data.actor };
    };

    /** A command from a joined socket; every successful one is broadcast to the party. */
    const command = <T>(
      event: string,
      opts: { hostOnly?: boolean; schema?: z.ZodType<T> },
      run: (s: Session, cmd: T) => Reply | Promise<Reply>,
    ) => {
      on(event, async (payload) => {
        const s = session(opts.hostOnly ?? false);
        if (typeof s === 'string') return fail(s);
        const cmd = opts.schema?.safeParse(payload);
        if (cmd && !cmd.success) return fail('INVALID');
        const reply = await run(s, cmd?.data as T);
        if (reply.ok && store.findById(s.party.id)) broadcast(s.party);
        return reply;
      });
    };

    const insert = (event: string, op: typeof addSong) => {
      command(event, { schema: VideoCmd }, async ({ party, actor }, { videoId }) => {
        if (party.queue.length >= MAX_QUEUE) return fail('QUEUE_FULL');
        if (lookupLimiter.isLimited(ip, now())) return fail('RATE_LIMITED');
        let video: VideoInfo;
        try {
          video = await provider.getVideo(videoId);
        } catch {
          lookupLimiter.record(ip, now());
          return fail('VIDEO_UNAVAILABLE');
        }
        // The party may have ended or expired while the video was resolving.
        if (!store.findById(party.id)) return fail('PARTY_NOT_FOUND');
        if (party.queue.length >= MAX_QUEUE) return fail('QUEUE_FULL');
        op(party, video, actor, now());
        return { ok: true };
      });
    };

    const result = (r: OpResult): Reply => (r.ok ? { ok: true } : fail(r.error));

    insert(EV.add, addSong);
    insert(EV.playNext, playNext);

    command(EV.move, { schema: MoveCmd }, ({ party }, { itemId, toIndex }) =>
      result(moveItem(party, itemId, toIndex, now())));

    command(EV.remove, { schema: ItemCmd }, ({ party, actor }, { itemId }) =>
      result(removeItem(party, itemId, actor, now())));

    command(EV.skip, { schema: ItemCmd }, ({ party }, { itemId }) =>
      result(advance(party, itemId, now())));

    command(EV.restart, { schema: ItemCmd }, ({ party }, { itemId }) =>
      result(restart(party, itemId, now())));

    command(EV.previous, { schema: PreviousCmd }, ({ party }, { itemId }) =>
      result(previous(party, itemId, now())));

    command(EV.replay, { schema: ItemCmd }, ({ party, actor }, { itemId }) =>
      party.queue.length >= MAX_QUEUE ? fail('QUEUE_FULL') : result(replay(party, itemId, actor, now())));

    command(EV.trackEnded, { hostOnly: true, schema: ItemCmd }, ({ party }, { itemId }) =>
      result(advance(party, itemId, now())));

    command(EV.trackError, { hostOnly: true, schema: TrackErrorCmd }, ({ party }, { itemId }) =>
      result(advance(party, itemId, now(), { failed: true })));

    command(EV.playback, { hostOnly: true, schema: PlaybackCmd }, ({ party }, { state, positionSec }) => {
      setPlayback(party, state, positionSec, now());
      return { ok: true };
    });

    command(EV.rotateCode, { hostOnly: true }, ({ party }) => {
      const code = store.rotateCode(party);
      party.lastActivity = now();
      return { ok: true, code };
    });

    command(EV.endParty, { hostOnly: true }, ({ party }) => {
      closeParty(io, store, party);
      return { ok: true };
    });
  });
}
