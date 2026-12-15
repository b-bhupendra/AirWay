import { createVerify } from 'node:crypto';
import firebaseConfig from '../../firebase-applet-config.json';

export interface VerifiedFirebaseUser {
  uid: string;
  emailVerified: boolean;
  email?: string;
}

interface CertCache {
  certs: Record<string, string>;
  expiresAtMs: number;
}

const GOOGLE_SECURETOKEN_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let certCache: CertCache | null = null;
let certFetchInFlight: Promise<Record<string, string> | null> | null = null;

function getFirebaseProjectId(): string {
  const fromEnv = process.env.FIREBASE_PROJECT_ID?.trim();
  if (fromEnv) return fromEnv;
  return typeof firebaseConfig.projectId === 'string' ? firebaseConfig.projectId.trim() : '';
}

function decodeBase64UrlToBuffer(segment: string): Buffer | null {
  if (!segment || !/^[A-Za-z0-9_-]+$/.test(segment)) return null;
  const padLen = (4 - (segment.length % 4)) % 4;
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat(padLen);
  try {
    return Buffer.from(normalized, 'base64');
  } catch {
    return null;
  }
}

function parseMaxAgeMs(cacheControlHeader: string | null): number {
  if (!cacheControlHeader) return 5 * 60 * 1000;
  const match = /max-age=(\d+)/i.exec(cacheControlHeader);
  if (!match) return 5 * 60 * 1000;
  const seconds = Number.parseInt(match[1], 10);
  if (!Number.isFinite(seconds) || seconds < 60) return 60 * 1000;
  return Math.min(seconds, 6 * 3600) * 1000;
}

async function fetchGooglePublicCerts(forceRefresh = false): Promise<Record<string, string> | null> {
  const now = Date.now();
  if (!forceRefresh && certCache && certCache.expiresAtMs > now) {
    return certCache.certs;
  }
  if (certFetchInFlight) {
    return certFetchInFlight;
  }

  certFetchInFlight = (async () => {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      const res = await fetch(GOOGLE_SECURETOKEN_CERTS_URL, {
        method: 'GET',
        signal: controller.signal,
        cache: 'no-store',
      });
      clearTimeout(timer);
      if (!res.ok) return certCache?.certs ?? null;
      const parsed = (await res.json()) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return certCache?.certs ?? null;
      }
      const certs: Record<string, string> = {};
      for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
        if (typeof v === 'string' && v.includes('BEGIN CERTIFICATE')) {
          certs[k] = v;
        }
      }
      if (Object.keys(certs).length === 0) {
        return certCache?.certs ?? null;
      }
      const maxAgeMs = parseMaxAgeMs(res.headers.get('cache-control'));
      certCache = { certs, expiresAtMs: Date.now() + maxAgeMs };
      return certs;
    } catch {
      return certCache?.certs ?? null;
    } finally {
      certFetchInFlight = null;
    }
  })();

  return certFetchInFlight;
}

export function extractBearerToken(authHeader: string | null): string | null {
  if (!authHeader) return null;
  const trimmed = authHeader.trim();
  if (!trimmed.toLowerCase().startsWith('bearer ')) return null;
  const token = trimmed.slice(7).trim();
  if (token.length < 32 || token.length > 8192) return null;
  return token;
}

export async function verifyFirebaseIdToken(token: string): Promise<VerifiedFirebaseUser | null> {
  const projectId = getFirebaseProjectId();
  if (!projectId) return null;

  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, signatureB64] = parts;

  const headerBuf = decodeBase64UrlToBuffer(headerB64);
  const payloadBuf = decodeBase64UrlToBuffer(payloadB64);
  const signatureBuf = decodeBase64UrlToBuffer(signatureB64);
  if (!headerBuf || !payloadBuf || !signatureBuf) return null;

  let header: { alg?: unknown; kid?: unknown };
  let payload: {
    aud?: unknown;
    iss?: unknown;
    sub?: unknown;
    exp?: unknown;
    iat?: unknown;
    auth_time?: unknown;
    email?: unknown;
    email_verified?: unknown;
  };
  try {
    header = JSON.parse(headerBuf.toString('utf8'));
    payload = JSON.parse(payloadBuf.toString('utf8'));
  } catch {
    return null;
  }

  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || header.kid.length === 0) {
    return null;
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const expectedIssuer = `https://securetoken.google.com/${projectId}`;
  if (payload.aud !== projectId) return null;
  if (payload.iss !== expectedIssuer) return null;
  if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp) || payload.exp <= nowSec) {
    return null;
  }
  if (typeof payload.iat !== 'number' || !Number.isFinite(payload.iat) || payload.iat > nowSec + 300) {
    return null;
  }
  if (
    typeof payload.sub !== 'string' ||
    payload.sub.length < 3 ||
    payload.sub.length > 128 ||
    !/^[a-zA-Z0-9_:-]+$/.test(payload.sub)
  ) {
    return null;
  }

  let certs = await fetchGooglePublicCerts(false);
  let pem = certs?.[header.kid];
  if (!pem) {
    // Key may have rotated; force a single refresh.
    certs = await fetchGooglePublicCerts(true);
    pem = certs?.[header.kid];
  }
  if (!pem) return null;

  try {
    const verifier = createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();
    const validSig = verifier.verify(pem, signatureBuf);
    if (!validSig) return null;
  } catch {
    return null;
  }

  return {
    uid: payload.sub,
    emailVerified: payload.email_verified === true,
    email: typeof payload.email === 'string' ? payload.email : undefined,
  };
}
