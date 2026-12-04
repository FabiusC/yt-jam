// Guessing who the artist is from a channel and title; YouTube does not say.
interface Upload { title: string; channel: string }

export const normalizeName = (name: string) =>
  name.normalize('NFD').toLowerCase().replace(/\bofficial\b|\boficial\b/g, '').replace(/[^\p{L}\p{N}]/gu, '');

const TOPIC = / - Topic$/;
const VEVO = /VEVO$/;

const titlePrefix = (title: string) => (title.includes(' - ') ? title.slice(0, title.indexOf(' - ')) : undefined);

/** The artist whose own upload this is, or undefined for somebody else's channel. */
export function artistKey({ title, channel }: Upload): string | undefined {
  if (TOPIC.test(channel)) return normalizeName(channel.replace(TOPIC, '')) || undefined;
  if (VEVO.test(channel)) return normalizeName(channel.replace(VEVO, '')) || undefined;
  const own = normalizeName(channel);
  const prefix = titlePrefix(title);
  return own && prefix && normalizeName(prefix) === own ? own : undefined;
}

/** An artist's own channel that can list songs. "Topic" channels cannot. */
export const isOfficialChannel = (v: Upload) => !TOPIC.test(v.channel) && artistKey(v) !== undefined;

/** Names under which the official channel behind this upload may be known, best guess first. */
export function artistCandidates(v: Upload): string[] {
  const names = [artistKey(v), normalizeName(v.channel), normalizeName(titlePrefix(v.title) ?? '')];
  return names.filter((n): n is string => !!n);
}

/** Two uploads of the same song usually share this. */
export function songKey(title: string): string {
  const bare = title.replace(/\([^)]*\)|\[[^\]]*\]/g, ' ');
  const at = bare.indexOf(' - ');
  return normalizeName(at < 0 ? bare : bare.slice(at + 3));
}
