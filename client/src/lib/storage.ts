export interface GuestCreds { token: string; name: string }

// Holds only what localStorage refused to save (private mode, blocked site data), for this tab.
const memory = new Map<string, string>();

function read(key: string): string | null {
  const unsaved = memory.get(key);
  if (unsaved !== undefined) return unsaved;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
    memory.delete(key);
  } catch {
    memory.set(key, value);
  }
}

const hostKey = (code: string) => `ytjam:host:${code}`;
const guestKey = (code: string) => `ytjam:guest:${code}`;

export const storage = {
  getHost: (code: string) => read(hostKey(code)),
  setHost: (code: string, token: string) => write(hostKey(code), token),
  getGuest(code: string): GuestCreds | null {
    try {
      const v = JSON.parse(read(guestKey(code)) ?? 'null');
      return typeof v?.token === 'string' && typeof v?.name === 'string' ? v : null;
    } catch {
      return null;
    }
  },
  setGuest: (code: string, creds: GuestCreds) => write(guestKey(code), JSON.stringify(creds)),
};
