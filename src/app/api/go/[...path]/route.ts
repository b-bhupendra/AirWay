import { NextRequest, NextResponse } from 'next/server';
import {
  buildCanyonChunkBinary,
  CHUNK_VERTEX_COUNT,
  evaluateSortie,
  generateSectorBlueprint,
  getBackendEngine,
  issueSortieSession,
  solveCCIPBallistics,
} from '../../../../server/backendEngine';
import { extractBearerToken, verifyFirebaseIdToken } from '../../../../server/firebaseAuthVerify';

const MAX_BODY_BYTES = 64 * 1024;

// Optional external Go backend proxy resolution with strict anti-loop & protocol validation.
function resolveExternalGoOrigin(): string | null {
  const raw = process.env.GO_BACKEND_URL?.trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    // Never proxy back onto our own container ports (3000 Next.js or 8080 nginx proxy)
    const host = parsed.hostname.toLowerCase();
    const port = parsed.port || (parsed.protocol === 'https:' ? '443' : '80');
    if ((host === '127.0.0.1' || host === 'localhost' || host === '0.0.0.0') && (port === '3000' || port === '8080')) {
      return null;
    }
    // Block cloud metadata IP
    if (host === '169.254.169.254') {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

async function tryProxyToGo(
  request: NextRequest,
  subPath: string,
  bodyBuffer?: ArrayBuffer
): Promise<NextResponse | null> {
  const origin = resolveExternalGoOrigin();
  if (!origin) return null;

  const qs = request.nextUrl.searchParams.toString();
  const targetUrl = `${origin}/api/${subPath}${qs ? `?${qs}` : ''}`;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 900);
    const res = await fetch(targetUrl, {
      method: request.method,
      headers: request.method === 'POST' ? { 'Content-Type': 'application/json' } : undefined,
      body: request.method === 'POST' ? bodyBuffer : undefined,
      signal: controller.signal,
      cache: 'no-store',
    });
    clearTimeout(timeout);

    const buf = await res.arrayBuffer();
    const headers = new Headers();
    const ct = res.headers.get('content-type');
    if (ct) headers.set('Content-Type', ct);
    const cc = res.headers.get('cache-control');
    if (cc) headers.set('Cache-Control', cc);
    const etag = res.headers.get('etag');
    if (etag) headers.set('ETag', etag);
    headers.set('X-Content-Type-Options', 'nosniff');
    headers.set('X-Backend-Runtime', 'go');

    return new NextResponse(buf, { status: res.status, headers });
  } catch {
    // External Go backend unreachable -> seamlessly execute embedded server engine
    return null;
  }
}

async function parseJsonBody(
  bodyBuffer: ArrayBuffer
): Promise<{ data?: Record<string, unknown>; error?: string }> {
  if (bodyBuffer.byteLength > MAX_BODY_BYTES) {
    return { error: 'request body exceeds 64 KB limit' };
  }
  try {
    const text = new TextDecoder().decode(bodyBuffer);
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { error: 'JSON object payload required' };
    }
    return { data: parsed as Record<string, unknown> };
  } catch {
    return { error: 'invalid JSON payload' };
  }
}

function jsonWithHeaders(payload: unknown, status = 200, extraHeaders?: Record<string, string>) {
  return NextResponse.json(payload, {
    status,
    headers: {
      'X-Content-Type-Options': 'nosniff',
      'X-Backend-Runtime': 'nextjs-embedded',
      ...extraHeaders,
    },
  });
}

async function handleRequest(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
): Promise<NextResponse> {
  const { path } = await context.params;
  const subPath = (path ?? []).join('/');
  const method = request.method;

  let bodyBuffer: ArrayBuffer | undefined;
  if (method === 'POST') {
    bodyBuffer = await request.arrayBuffer();
    if (bodyBuffer.byteLength > MAX_BODY_BYTES) {
      return jsonWithHeaders({ error: 'request body exceeds 64 KB limit' }, 413);
    }
  }

  // Prefer external Go backend only for non-mutating/stateless endpoints if configured and reachable
  const isAuthenticatedWrite =
    method === 'POST' && (subPath === 'leaderboard/submit' || subPath === 'pilot/callsign');
  if (!isAuthenticatedWrite) {
    const proxied = await tryProxyToGo(request, subPath, bodyBuffer);
    if (proxied) return proxied;
  }

  const engine = getBackendEngine();
  const sp = request.nextUrl.searchParams;

  if (method === 'GET' && subPath === 'health') {
    return jsonWithHeaders({
      status: 'ok',
      service: 'airway-embedded-backend',
      runtime: 'nextjs-node',
      uptimeSeconds: Number(((Date.now() - engine.startedAt) / 1000).toFixed(2)),
      timestamp: new Date().toISOString(),
      capabilities: [
        'scoring-engine',
        'sortie-hmac-verification',
        'firebase-id-token-auth',
        'idempotent-run-validation',
        'leaderboard-binary-rank',
        'terrain-chunk-binary',
        'ccip-ballistics',
        'sector-blueprints',
      ],
    });
  }

  if (method === 'POST' && subPath === 'sortie/start') {
    const parsed = bodyBuffer && bodyBuffer.byteLength > 0
      ? await parseJsonBody(bodyBuffer)
      : { data: {} };
    const mode = parsed.data?.mode ?? 'sortie';
    const session = issueSortieSession(mode);
    return jsonWithHeaders(session, 200);
  }

  if (method === 'GET' && subPath === 'sortie/stats') {
    return jsonWithHeaders(engine.getStats());
  }

  if (method === 'POST' && subPath === 'sortie/telemetry') {
    const parsed = await parseJsonBody(bodyBuffer!);
    if (parsed.error || !parsed.data) {
      return jsonWithHeaders({ error: parsed.error || 'invalid JSON payload' }, 400);
    }
    const rawScore = Number(parsed.data.score ?? 0);
    if (!Number.isFinite(rawScore) || rawScore < 0) {
      return jsonWithHeaders({ error: 'score must be non-negative' }, 400);
    }
    const recorded = engine.recordTelemetry(parsed.data);
    return jsonWithHeaders(recorded, 201);
  }

  if (method === 'POST' && subPath === 'sortie/evaluate') {
    const parsed = await parseJsonBody(bodyBuffer!);
    if (parsed.error || !parsed.data) {
      return jsonWithHeaders({ error: parsed.error || 'invalid sortie evaluation payload' }, 400);
    }
    return jsonWithHeaders(evaluateSortie(parsed.data));
  }

  if (method === 'GET' && subPath === 'leaderboard') {
    const mode = sp.get('mode') ?? 'sortie';
    const limit = Number.parseInt(sp.get('limit') ?? '50', 10) || 50;
    return jsonWithHeaders(engine.getTopLeaderboard(mode, limit));
  }

  if (method === 'POST' && subPath === 'leaderboard/submit') {
    const token = extractBearerToken(request.headers.get('authorization'));
    if (!token) {
      return jsonWithHeaders({ error: 'authentication required' }, 401);
    }
    const verifiedUser = await verifyFirebaseIdToken(token);
    if (!verifiedUser) {
      return jsonWithHeaders({ error: 'invalid or expired authentication token' }, 401);
    }

    const parsed = await parseJsonBody(bodyBuffer!);
    if (parsed.error || !parsed.data) {
      return jsonWithHeaders({ error: parsed.error || 'invalid leaderboard submission' }, 400);
    }
    // Derive uid exclusively from the verified Firebase ID token, never trusting body.uid.
    const result = engine.submitLeaderboard({
      ...parsed.data,
      uid: verifiedUser.uid,
    });
    if ('error' in result) {
      return jsonWithHeaders({ error: result.error }, 400);
    }
    return jsonWithHeaders(result, 201);
  }

  if (method === 'POST' && subPath === 'leaderboard/standing') {
    const parsed = await parseJsonBody(bodyBuffer!);
    if (parsed.error || !parsed.data) {
      return jsonWithHeaders({ error: parsed.error || 'invalid standing request' }, 400);
    }
    const score = Number(parsed.data.score ?? 0);
    return jsonWithHeaders(engine.computeStanding(parsed.data.mode, score, false));
  }

  if (method === 'GET' && subPath === 'pilot/profile') {
    const token = extractBearerToken(request.headers.get('authorization'));
    if (!token) {
      return jsonWithHeaders({ error: 'authentication required' }, 401);
    }
    const verifiedUser = await verifyFirebaseIdToken(token);
    if (!verifiedUser) {
      return jsonWithHeaders({ error: 'invalid or expired authentication token' }, 401);
    }
    const profile = engine.getProfile(verifiedUser.uid);
    if (!profile) {
      return jsonWithHeaders({ error: 'pilot profile not found' }, 404);
    }
    return jsonWithHeaders(profile);
  }

  if (method === 'POST' && subPath === 'pilot/callsign') {
    const token = extractBearerToken(request.headers.get('authorization'));
    if (!token) {
      return jsonWithHeaders({ error: 'authentication required' }, 401);
    }
    const verifiedUser = await verifyFirebaseIdToken(token);
    if (!verifiedUser) {
      return jsonWithHeaders({ error: 'invalid or expired authentication token' }, 401);
    }
    const parsed = await parseJsonBody(bodyBuffer!);
    if (parsed.error || !parsed.data) {
      return jsonWithHeaders({ error: parsed.error || 'invalid callsign payload' }, 400);
    }
    const res = engine.updateCallsign(verifiedUser.uid, parsed.data.callsign);
    if ('error' in res) {
      return jsonWithHeaders({ error: res.error }, 400);
    }
    return jsonWithHeaders(res.profile);
  }

  if (method === 'GET' && subPath === 'terrain/chunk') {
    const rawZ = sp.get('zCenter');
    const zCenter = rawZ ? Number.parseFloat(rawZ) : 0;
    if (!Number.isFinite(zCenter) || Math.abs(zCenter) > 1e7) {
      return jsonWithHeaders({ error: 'invalid zCenter coordinate' }, 400);
    }
    const buf = buildCanyonChunkBinary(zCenter);
    return new NextResponse(buf, {
      status: 200,
      headers: {
        'Content-Type': 'application/octet-stream',
        'Cache-Control': 'public, max-age=3600, immutable',
        ETag: `"chunk-${zCenter.toFixed(2)}"`,
        'X-Vertex-Count': String(CHUNK_VERTEX_COUNT),
        'X-Content-Type-Options': 'nosniff',
        'X-Backend-Runtime': 'nextjs-embedded',
      },
    });
  }

  if (method === 'POST' && subPath === 'ballistics/ccip') {
    const parsed = await parseJsonBody(bodyBuffer!);
    if (parsed.error || !parsed.data) {
      return jsonWithHeaders({ error: parsed.error || 'invalid CCIP request' }, 400);
    }
    return jsonWithHeaders(solveCCIPBallistics(parsed.data));
  }

  if (method === 'GET' && subPath === 'mission/sector') {
    const sector = Number.parseInt(sp.get('sector') ?? '1', 10) || 1;
    const mode = sp.get('mode') ?? 'sortie';
    const seed = Number.parseInt(sp.get('seed') ?? '0', 10) || 0;
    return jsonWithHeaders(generateSectorBlueprint(sector, mode, seed), 200, {
      'Cache-Control': 'public, max-age=3600',
    });
  }

  return jsonWithHeaders({ error: 'endpoint not found' }, 404);
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
): Promise<NextResponse> {
  return handleRequest(request, context);
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
): Promise<NextResponse> {
  return handleRequest(request, context);
}
