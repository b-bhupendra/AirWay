import { randomBytes } from 'node:crypto';
import type { RadioCommandId, StrikeTeam } from '../game/canyonStrike/types';
import { sanitizeCallsign } from './backendEngine';

export interface StrikeRoomMember {
  clientId: string;
  callsign: string;
  team: StrikeTeam;
  ready: boolean;
  joinedAtMs: number;
  lastSeenMs: number;
}

export interface StrikeRoomEvent {
  id: number;
  type: 'join' | 'leave' | 'radio' | 'round_sync';
  sender: string;
  team: StrikeTeam;
  message: string;
  timestampMs: number;
}

export interface StrikeRoomSnapshot {
  roomCode: string;
  members: StrikeRoomMember[];
  botBackfillCount: number;
  events: StrikeRoomEvent[];
  createdAtMs: number;
}

type Subscriber = (payload: string) => void;

interface StrikeRoomInternal {
  roomCode: string;
  members: Map<string, StrikeRoomMember>;
  events: StrikeRoomEvent[];
  subscribers: Set<Subscriber>;
  createdAtMs: number;
  lastActivityMs: number;
  nextEventId: number;
}

const MAX_ROOMS = 80;
const ROOM_IDLE_TTL_MS = 30 * 60 * 1000;
const MEMBER_STALE_MS = 90_000;

export function sanitizeRoomCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  return cleaned.length >= 4 ? cleaned : null;
}

export function sanitizeClientId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (trimmed.length < 6 || trimmed.length > 64) return null;
  if (!/^[a-zA-Z0-9_-]+$/.test(trimmed)) return null;
  return trimmed;
}

class CanyonStrikeMatchHub {
  private rooms = new Map<string, StrikeRoomInternal>();

  private pruneStale(): void {
    const now = Date.now();
    for (const [code, room] of this.rooms.entries()) {
      for (const [cid, m] of room.members.entries()) {
        if (now - m.lastSeenMs > MEMBER_STALE_MS) {
          room.members.delete(cid);
        }
      }
      if (
        (room.members.size === 0 && room.subscribers.size === 0 && now - room.lastActivityMs > 60_000) ||
        now - room.lastActivityMs > ROOM_IDLE_TTL_MS
      ) {
        this.rooms.delete(code);
      }
    }
  }

  private getOrCreateRoom(codeRaw?: string | null): StrikeRoomInternal {
    this.pruneStale();
    const existingCode = sanitizeRoomCode(codeRaw);
    if (existingCode && this.rooms.has(existingCode)) {
      return this.rooms.get(existingCode)!;
    }
    const code =
      existingCode ??
      randomBytes(3)
        .toString('hex')
        .toUpperCase()
        .slice(0, 6);

    if (this.rooms.size >= MAX_ROOMS) {
      const oldestKey = this.rooms.keys().next().value;
      if (oldestKey) this.rooms.delete(oldestKey);
    }

    const room: StrikeRoomInternal = {
      roomCode: code,
      members: new Map(),
      events: [],
      subscribers: new Set(),
      createdAtMs: Date.now(),
      lastActivityMs: Date.now(),
      nextEventId: 1,
    };
    this.rooms.set(code, room);
    return room;
  }

  private snapshot(room: StrikeRoomInternal): StrikeRoomSnapshot {
    const members = Array.from(room.members.values());
    return {
      roomCode: room.roomCode,
      members,
      botBackfillCount: Math.max(0, 6 - members.length),
      events: room.events.slice(-15),
      createdAtMs: room.createdAtMs,
    };
  }

  private broadcast(room: StrikeRoomInternal): void {
    const data = `data: ${JSON.stringify(this.snapshot(room))}\n\n`;
    for (const send of room.subscribers) {
      try {
        send(data);
      } catch {
        room.subscribers.delete(send);
      }
    }
  }

  public joinRoom(params: {
    roomCode?: string | null;
    clientId: string;
    callsign: string;
    preferredTeam?: StrikeTeam;
  }): StrikeRoomSnapshot {
    const room = this.getOrCreateRoom(params.roomCode);
    const now = Date.now();
    room.lastActivityMs = now;
    const callsign = sanitizeCallsign(params.callsign, 'WARTHOG-1');

    // Idempotent join check
    const existing = room.members.get(params.clientId);
    if (existing) {
      existing.callsign = callsign;
      existing.lastSeenMs = now;
      this.broadcast(room);
      return this.snapshot(room);
    }

    const attCount = Array.from(room.members.values()).filter((m) => m.team === 'attackers').length;
    const defCount = Array.from(room.members.values()).filter((m) => m.team === 'defenders').length;
    let team: StrikeTeam = params.preferredTeam === 'defenders' ? 'defenders' : 'attackers';
    if (team === 'attackers' && attCount >= 3 && defCount < 3) team = 'defenders';
    if (team === 'defenders' && defCount >= 3 && attCount < 3) team = 'attackers';

    room.members.set(params.clientId, {
      clientId: params.clientId,
      callsign,
      team,
      ready: true,
      joinedAtMs: now,
      lastSeenMs: now,
    });
    room.events.push({
      id: room.nextEventId++,
      type: 'join',
      sender: callsign,
      team,
      message: `${callsign} joined ${team === 'attackers' ? 'Strike Wing' : 'Interceptor Wing'}`,
      timestampMs: now,
    });
    if (room.events.length > 30) room.events.shift();
    this.broadcast(room);
    return this.snapshot(room);
  }

  public leaveRoom(roomCodeRaw: unknown, clientId: string): void {
    const code = sanitizeRoomCode(roomCodeRaw);
    if (!code) return;
    const room = this.rooms.get(code);
    if (!room) return;
    const member = room.members.get(clientId);
    if (!member) return;
    room.members.delete(clientId);
    room.lastActivityMs = Date.now();
    room.events.push({
      id: room.nextEventId++,
      type: 'leave',
      sender: member.callsign,
      team: member.team,
      message: `${member.callsign} left — Comp AI wingman backfilled`,
      timestampMs: Date.now(),
    });
    this.broadcast(room);
  }

  public handleRadio(roomCodeRaw: unknown, clientId: string, command: RadioCommandId): StrikeRoomSnapshot | null {
    const code = sanitizeRoomCode(roomCodeRaw);
    if (!code) return null;
    const room = this.rooms.get(code);
    if (!room) return null;
    const member = room.members.get(clientId);
    if (!member) return null;
    member.lastSeenMs = Date.now();
    room.lastActivityMs = Date.now();

    const texts: Record<RadioCommandId, string> = {
      push_a: 'Push Site A (Radar Spire)!',
      push_b: 'Push Site B (Fuel Silo)!',
      hold: 'Hold positions!',
      drop_payload: 'Drop the Payload!',
    };
    room.events.push({
      id: room.nextEventId++,
      type: 'radio',
      sender: member.callsign,
      team: member.team,
      message: texts[command] ?? 'Copy that!',
      timestampMs: Date.now(),
    });
    if (room.events.length > 30) room.events.shift();
    this.broadcast(room);
    return this.snapshot(room);
  }

  public subscribe(roomCodeRaw: unknown, send: Subscriber): () => void {
    const room = this.getOrCreateRoom(typeof roomCodeRaw === 'string' ? roomCodeRaw : undefined);
    room.subscribers.add(send);
    send(`data: ${JSON.stringify(this.snapshot(room))}\n\n`);
    return () => {
      room.subscribers.delete(send);
    };
  }

  public listActiveRooms(): Array<{ roomCode: string; humans: number; bots: number }> {
    this.pruneStale();
    return Array.from(this.rooms.values())
      .filter((r) => r.members.size > 0)
      .slice(0, 12)
      .map((r) => ({
        roomCode: r.roomCode,
        humans: r.members.size,
        bots: Math.max(0, 6 - r.members.size),
      }));
  }
}

const hubKey = '__canyonStrikeMatchHub__';
const g = globalThis as unknown as Record<string, CanyonStrikeMatchHub | undefined>;

export function getCanyonStrikeHub(): CanyonStrikeMatchHub {
  if (!g[hubKey]) {
    g[hubKey] = new CanyonStrikeMatchHub();
  }
  return g[hubKey]!;
}
