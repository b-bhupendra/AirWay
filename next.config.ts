import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  images: {
    unoptimized: true,
  },
  async rewrites() {
    const goBackendUrl = process.env.GO_BACKEND_URL || 'http://127.0.0.1:8080';
    return [
      {
        source: '/api/go/:path*',
        destination: `${goBackendUrl}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
