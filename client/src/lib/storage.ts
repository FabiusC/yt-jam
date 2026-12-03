export interface GuestCreds { token: string; name: string }

// Fallback for browsers where localStorage throws (private mode, blocked site data).
const memory = new Map<string, string>();

function read(key: string): string | null {
  try {
    return localStorage.getItem(key) ?? memory.get(key) ?? null;
  } catch {
    return memory.get(key) ?? null;
  }
}

function write(key: string, value: string): void {
  memory.set(key, value);
  try {
    localStorage.setItem(key, value);
  } catch {
    // kept in memory for this tab only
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
