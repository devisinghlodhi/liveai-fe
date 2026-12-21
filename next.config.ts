import { existsSync } from 'node:fs';
import path from 'node:path';
import type { NextConfig } from 'next';

// the pnpm workspace root, so @liveai/* packages resolve; on its own (Vercel) this folder is the root
const workspace = path.resolve(process.cwd(), '..');
const root = existsSync(path.join(workspace, 'pnpm-workspace.yaml')) ? workspace : process.cwd();

const nextConfig: NextConfig = {
  devIndicators: false, // the round "N" badge covers buttons on phones; errors still show
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    root,
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
};

export default nextConfig;
