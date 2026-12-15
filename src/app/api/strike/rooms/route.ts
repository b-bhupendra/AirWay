import { NextRequest, NextResponse } from 'next/server';
import {
  getCanyonStrikeHub,
  sanitizeClientId,
  sanitizeRoomCode,
} from '../../../../server/canyonStrikeHub';
import type { RadioCommandId, StrikeTeam } from '../../../../game/canyonStrike/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ALLOWED_RADIO = new Set<RadioCommandId>(['push_a', 'push_b', 'hold', 'drop_payload']);

export async function GET() {
  const hub = getCanyonStrikeHub();
  return NextResponse.json({ rooms: hub.listActiveRooms() });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      action?: string;
      roomCode?: string;
      clientId?: string;
      callsign?: string;
      preferredTeam?: string;
      radioCommand?: string;
    };

    const clientId = sanitizeClientId(body.clientId);
    if (!clientId) {
      return NextResponse.json({ error: 'Valid clientId is required' }, { status: 400 });
    }

    const hub = getCanyonStrikeHub();
    const action = typeof body.action === 'string' ? body.action.trim() : '';

    if (action === 'join') {
      const preferredTeam: StrikeTeam =
        body.preferredTeam === 'defenders' ? 'defenders' : 'attackers';
      const snap = hub.joinRoom({
        roomCode: sanitizeRoomCode(body.roomCode),
        clientId,
        callsign: typeof body.callsign === 'string' ? body.callsign : 'WARTHOG-1',
        preferredTeam,
      });
      return NextResponse.json({ room: snap });
    }

    if (action === 'leave') {
      hub.leaveRoom(body.roomCode, clientId);
      return NextResponse.json({ ok: true });
    }

    if (action === 'radio') {
      const cmd = body.radioCommand as RadioCommandId;
      if (!ALLOWED_RADIO.has(cmd)) {
        return NextResponse.json({ error: 'Invalid radio command' }, { status: 400 });
      }
      const snap = hub.handleRadio(body.roomCode, clientId, cmd);
      if (!snap) {
        return NextResponse.json({ error: 'Room not found' }, { status: 404 });
      }
      return NextResponse.json({ room: snap });
    }

    return NextResponse.json({ error: 'Unsupported action' }, { status: 400 });
  } catch {
    return NextResponse.json({ error: 'Invalid request payload' }, { status: 400 });
  }
}
