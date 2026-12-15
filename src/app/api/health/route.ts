import { NextResponse } from 'next/server';

export async function GET() {
  const goBackendUrl = process.env.GO_BACKEND_URL || 'http://127.0.0.1:8080';
  let goStatus: { reachable: boolean; data?: unknown } = { reachable: false };

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 1000);
    const res = await fetch(`${goBackendUrl}/api/health`, {
      signal: controller.signal,
      cache: 'no-store',
    });
    clearTimeout(timeout);
    if (res.ok) {
      goStatus = { reachable: true, data: await res.json() };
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
