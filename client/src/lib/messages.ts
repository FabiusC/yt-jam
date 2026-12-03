const MESSAGES: Record<string, string> = {
  QUOTA_EXCEEDED: 'Search is out for today — paste a YouTube link instead.',
  VIDEO_UNAVAILABLE: "That video can't be played here. Try another version (lyrics or audio).",
  RATE_LIMITED: 'Slow down a bit — try again in a minute.',
  NOT_FOUND: 'That song already moved or played.',
  PARTY_NOT_FOUND: "That party code doesn't exist or has ended. Ask the host for the new code.",
  QUEUE_FULL: 'The queue is full — wait for a few songs to play.',
  PARTY_FULL: 'This party is full.',
  FORBIDDEN: "You're not allowed to do that. Try refreshing the page.",
};

export const errorMessage = (code?: string) =>
  (code && MESSAGES[code]) || 'Something went wrong — check your connection and try again.';
