import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // stop the dev server writing AGENTS.md files for coding tools into the repo
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default nextConfig;
