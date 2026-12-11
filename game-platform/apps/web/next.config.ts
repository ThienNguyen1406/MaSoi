import type { NextConfig } from 'next';

// Production: static export to ./out, served by the Worker as static assets (no Next server, no adapter).
// Dev (`next dev`): /api is proxied to wrangler dev on :8790; WebSocket connects straight to NEXT_PUBLIC_WS_ORIGIN.
const isDev = process.env.NODE_ENV !== 'production';
const config: NextConfig = {
  output: isDev ? undefined : 'export',
  trailingSlash: true,
  images: { unoptimized: true },
  transpilePackages: ['@gp/shared'],
  ...(isDev ? { rewrites: async () => [{ source: '/api/:path*', destination: 'http://127.0.0.1:8790/api/:path*' }] } : {}),
};
export default config;
