import { NextRequest } from 'next/server';
import { getCanyonStrikeHub, sanitizeRoomCode } from '../../../../server/canyonStrikeHub';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const roomCode = sanitizeRoomCode(req.nextUrl.searchParams.get('room'));
  if (!roomCode) {
    return new Response('Missing or invalid room code', { status: 400 });
  }

  const encoder = new TextEncoder();
  const hub = getCanyonStrikeHub();

  const stream = new ReadableStream({
    start(controller) {
      const unsubscribe = hub.subscribe(roomCode, (chunk) => {
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          // Stream closed
        }
      });

      const keepAlive = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(': keepalive\n\n'));
        } catch {
          clearInterval(keepAlive);
          unsubscribe();
        }
      }, 20_000);

      req.signal.addEventListener('abort', () => {
        clearInterval(keepAlive);
        unsubscribe();
        try {
          controller.close();
        } catch {
          // already closed
        }
      });
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}
