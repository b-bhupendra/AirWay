import { NextResponse } from 'next/server';
import { getBackendEngine } from '../../../server/backendEngine';

function resolveExternalGoOrigin(): string | null {
  const raw = process.env.GO_BACKEND_URL?.trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    const port = parsed.port || (parsed.protocol === 'https:' ? '443' : '80');
    if ((host === '127.0.0.1' || host === 'localhost' || host === '0.0.0.0') && (port === '3000' || port === '8080')) {
      return null;
    }
    if (host === '169.254.169.254') return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

export async function GET() {
  const externalOrigin = resolveExternalGoOrigin();
  let externalGo: { reachable: boolean; data?: unknown } = { reachable: false };

  if (externalOrigin) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 800);
      const res = await fetch(`${externalOrigin}/api/health`, {
        signal: controller.signal,
        cache: 'no-store',
      });
      clearTimeout(timeout);
      if (res.ok) {
        const data = (await res.json()) as { service?: string };
        if (data?.service === 'airway-go-backend') {
          externalGo = { reachable: true, data };
        }
      }
    } catch {
      // External Go service offline — embedded Next.js backend handles all API traffic
    }
  }

  const engine = getBackendEngine();
  return NextResponse.json({
    status: 'ok',
    framework: 'nextjs',
    backend: {
      reachable: true,
      runtime: externalGo.reachable ? 'go' : 'nextjs-embedded',
      uptimeSeconds: Number(((Date.now() - engine.startedAt) / 1000).toFixed(2)),
    },
    goBackend: externalGo,
    timestamp: new Date().toISOString(),
  });
}
