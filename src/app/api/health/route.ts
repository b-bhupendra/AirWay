import { NextResponse } from 'next/server';

export async function GET() {
  const rawBackendUrl = process.env.GO_BACKEND_URL || 'http://127.0.0.1:8081';
  let goStatus: { reachable: boolean; data?: unknown } = { reachable: false };

  try {
    const parsed = new URL(rawBackendUrl);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 1000);
      const res = await fetch(`${parsed.origin}/api/health`, {
        signal: controller.signal,
        cache: 'no-store',
      });
      clearTimeout(timeout);
      if (res.ok) {
        const data = (await res.json()) as { service?: string };
        if (data?.service === 'airway-go-backend') {
          goStatus = { reachable: true, data };
        }
      }
    }
  } catch {
    // Go backend is optional when running Next.js standalone
  }

  return NextResponse.json({
    status: 'ok',
    framework: 'nextjs',
    goBackend: goStatus,
    timestamp: new Date().toISOString(),
  });
}
