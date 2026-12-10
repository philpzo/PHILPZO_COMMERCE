import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  transpilePackages: [
    '@philpzo/ui-web',
    '@philpzo/design-tokens',
    '@philpzo/contracts',
    '@philpzo/api-client',
  ],
};

export default nextConfig;
