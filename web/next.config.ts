import { withSerwist } from "@serwist/turbopack";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // stop the dev server writing AGENTS.md files for coding tools into the repo
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default withSerwist(createNextIntlPlugin()(nextConfig));
