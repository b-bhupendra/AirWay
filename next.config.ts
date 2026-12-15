import type { NextConfig } from 'next';

function resolveGoBackendOrigin(): string {
  const fallback = 'http://127.0.0.1:8081';
  const raw = process.env.GO_BACKEND_URL?.trim();
  if (!raw) return fallback;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.origin;
    }
  } catch {
    // Ignore invalid GO_BACKEND_URL values and fall back safely
  }
  return fallback;
}

const nextConfig: NextConfig = {
  images: {
    unoptimized: true,
  },
  allowedDevOrigins: ['*.run.app', 'localhost', '127.0.0.1'],
  async rewrites() {
    const goBackendOrigin = resolveGoBackendOrigin();
    return [
      {
        source: '/api/go/:path*',
        destination: `${goBackendOrigin}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
