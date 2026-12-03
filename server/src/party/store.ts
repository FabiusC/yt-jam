import { randomUUID } from 'node:crypto';
import { generateCode, generateToken } from './codes.js';
import type { Party } from './party.js';

const IDLE_LIMIT_MS = 12 * 3600_000;

export class PartyStore {
  private readonly byId = new Map<string, Party>();
  private readonly byCode = new Map<string, Party>();

  create(now: number): Party {
    const party: Party = {
      id: randomUUID(),
      code: this.freeCode(),
      hostToken: generateToken(),
      createdAt: now,
      lastActivity: now,
      version: 0,
      nowPlaying: null,
      playback: { state: 'idle', positionSec: 0, updatedAt: now },
      queue: [],
      history: [],
      guests: new Map(),
    };
    this.byId.set(party.id, party);
    this.byCode.set(party.code, party);
    return party;
  }

  findByCode(code: string): Party | undefined {
    return this.byCode.get(code.toUpperCase());
  }

  findById(id: string): Party | undefined {
    return this.byId.get(id);
  }

  rotateCode(p: Party): string {
    const next = this.freeCode();
    this.byCode.delete(p.code);
    p.code = next;
    p.version += 1;
    this.byCode.set(next, p);
    return next;
  }

  end(p: Party): void {
    this.byId.delete(p.id);
    this.byCode.delete(p.code);
  }

  sweep(now: number): Party[] {
    const stale = [...this.byId.values()].filter((p) => now - p.lastActivity > IDLE_LIMIT_MS);
    for (const p of stale) this.end(p);
    return stale;
  }

  private freeCode(): string {
    let code = generateCode();
    while (this.byCode.has(code)) code = generateCode();
    return code;
  }
}
