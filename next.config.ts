import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  // Live deploys build into a separate folder (NEXT_DIST_DIR) while the app keeps running, then swap.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  // Read at run time from node_modules instead of being bundled (large, CommonJS).
  serverExternalPackages: ['exceljs'],
  poweredByHeader: false,
  experimental: {
    // Project saves and Excel/JSON imports are sent through server actions (default limit 1 MB).
    serverActions: { bodySizeLimit: '8mb' },
  },
  async headers() {
    return [
      {
        // An internal tool: keep every page out of search engines, and never inside another site's frame.
        source: '/:path*',
        headers: [
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        ],
      },
    ]
  },
}

export default nextConfig
