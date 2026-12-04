/** A short artist name for a tab, guessed from the channel and title. */
export function artistName({ title, channel }: { title: string; channel: string }): string {
  if (/ - Topic$/.test(channel)) return channel.replace(/ - Topic$/, '');
  if (/VEVO$/.test(channel)) return channel.replace(/VEVO$/, '').replace(/([a-z])([A-Z])/g, '$1 $2');
  if (/ - \d+ - /.test(title)) return channel; // "Album - 18 - Song" does not start with the artist
  const at = title.indexOf(' - ');
  return at > 0 ? title.slice(0, at) : channel.replace(/\s*\b(official|oficial)\b/i, '');
}
