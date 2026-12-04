import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  output: 'standalone',
  serverExternalPackages: ['@electric-sql/pglite', 'pg', 'nodemailer'],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
