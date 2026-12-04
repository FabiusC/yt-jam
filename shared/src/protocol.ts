import { z } from 'zod';

export type ErrorCode =
  | 'PARTY_NOT_FOUND' | 'NOT_FOUND' | 'FORBIDDEN' | 'INVALID'
  | 'RATE_LIMITED' | 'VIDEO_UNAVAILABLE' | 'QUOTA_EXCEEDED'
  | 'QUEUE_FULL' | 'PARTY_FULL';

export type Ack<T = {}> = ({ ok: true } & T) | { ok: false; error: ErrorCode };

/** Which sort of upload a video looks like: the plain song, or a video clip. */
export type VideoKind = 'album' | 'audio' | 'lyrics' | 'video' | 'other';

export interface VideoInfo {
  videoId: string; title: string; channel: string; durationSec: number; thumbnail: string;
  kind?: VideoKind;
}
export interface QueueItem extends VideoInfo {
  id: string; addedById: string; addedByName: string; addedAt: number; failed?: boolean;
}
export interface PlaybackState {
  state: 'playing' | 'paused' | 'idle'; positionSec: number; updatedAt: number;
}
export interface PartyState {
  code: string; version: number; serverNow: number;
  nowPlaying: QueueItem | null; playback: PlaybackState;
  queue: QueueItem[]; history: QueueItem[];
}

const code = z.string().length(6);
const itemId = z.string().min(1).max(64);

export const JoinCmd = z.object({ code, name: z.string().trim().min(1).max(30), guestToken: z.string().max(100).optional() });
export type JoinCmd = z.infer<typeof JoinCmd>;
export const HostJoinCmd = z.object({ code, hostToken: z.string().min(1).max(100) });
export type HostJoinCmd = z.infer<typeof HostJoinCmd>;
export const VideoCmd = z.object({ videoId: z.string().regex(/^[A-Za-z0-9_-]{11}$/) });
export type VideoCmd = z.infer<typeof VideoCmd>;
export const MoveCmd = z.object({ itemId, toIndex: z.number().int().min(0) });
export type MoveCmd = z.infer<typeof MoveCmd>;
export const ItemCmd = z.object({ itemId });
export type ItemCmd = z.infer<typeof ItemCmd>;
/** `null` means nothing is playing. */
export const PreviousCmd = z.object({ itemId: itemId.nullable() });
export type PreviousCmd = z.infer<typeof PreviousCmd>;
export const TrackErrorCmd = z.object({ itemId, code: z.number().int() });
export type TrackErrorCmd = z.infer<typeof TrackErrorCmd>;
export const PlaybackCmd = z.object({ state: z.enum(['playing', 'paused']), positionSec: z.number().min(0) });
export type PlaybackCmd = z.infer<typeof PlaybackCmd>;

export const EV = {
  join: 'join', hostJoin: 'hostJoin', add: 'add', playNext: 'playNext', move: 'move', remove: 'remove',
  skip: 'skip', restart: 'restart', previous: 'previous', replay: 'replay', trackEnded: 'trackEnded', trackError: 'trackError', playback: 'playback',
  rotateCode: 'rotateCode', endParty: 'endParty', state: 'state', partyEnded: 'partyEnded',
} as const;
