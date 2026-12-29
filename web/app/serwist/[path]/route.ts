import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";

import { createSerwistRoute } from "@serwist/turbopack";

// changes with every build, so the offline page is fetched again after one
const revision =
  spawnSync("git", ["rev-parse", "HEAD"], { encoding: "utf-8" }).stdout?.trim() || randomUUID();

export const { dynamic, dynamicParams, revalidate, generateStaticParams, GET } = createSerwistRoute(
  {
    swSrc: "app/sw.ts",
    // every built file, with the map's worker (.mjs) and the fonts
    globPatterns: [".next/static/**/*.{js,mjs,css,woff2}", "public/icon-*.png"],
    // development copies of the map library, never loaded by a built site
    globIgnores: [".next/static/**/maplibre-gl*-dev.*"],
    additionalPrecacheEntries: [{ url: "/offline", revision }],
    useNativeEsbuild: true,
    // one of the map library's workers is over the 2 MB default, and offline maps need it
    maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
  },
);
