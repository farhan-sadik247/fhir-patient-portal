import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // This and agentUpgrade: don't let `next dev` write an AGENTS.md (ADR-009).
  agentRules: false,
  experimental: {
    agentUpgrade: false,
    serverActions: {
      // The default is 1 MB. Lab reports may have 5 MB, plus the form around it.
      bodySizeLimit: '6mb',
    },
  },
};

export default nextConfig;
