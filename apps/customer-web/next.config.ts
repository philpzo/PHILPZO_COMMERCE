import type { NextConfig } from 'next';

const securityHeaders = [
  {
    key: 'X-Content-Type-Options',
    value: 'nosniff',
  },
  {
    key: 'X-Frame-Options',
    value: 'DENY',
  },
  {
    key: 'Referrer-Policy',
    value: 'strict-origin-when-cross-origin',
  },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=()',
  },
];

const nextConfig: NextConfig = {
  transpilePackages: [
    '@philpzo/ui-web',
    '@philpzo/design-tokens',
    '@philpzo/contracts',
    '@philpzo/api-client',
  ],
  async headers() {
    return [
      {
        source: '/:path*',
        headers: securityHeaders,
      },
    ];
  },
  // Remove swcWasm to avoid compatibility issues
  experimental: {
    swcPlugins: [],
  },
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
