import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";

import { createSerwistRoute } from "@serwist/turbopack";

// changes with every build, so the offline page is fetched again after one
const revision =
  spawnSync("git", ["rev-parse", "HEAD"], { encoding: "utf-8" }).stdout?.trim() || randomUUID();

export const { dynamic, dynamicParams, revalidate, generateStaticParams, GET } = createSerwistRoute(
  {
    swSrc: "app/sw.ts",
    // every phone keeps only the "No connection" page; app/sw.ts fetches that page's own files,
    // and a search team saves its screen's files itself (lib/offline/saved-page.ts)
    globPatterns: ["public/icon-192.png"],
    additionalPrecacheEntries: [{ url: "/offline", revision }],
    useNativeEsbuild: true,
  },
);
