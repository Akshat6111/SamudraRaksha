// @vitest-environment node
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

// Anything here would let a browser act as the server, so it may never reach web code.
const FORBIDDEN = [
  /sb_secret_[A-Za-z0-9_-]{8,}/,
  /SUPABASE_SECRET_KEY/,
  /DATABASE_URL/,
  /DEMO_PASSWORD/,
  /VAPID_PRIVATE_KEY/,
];
const ROOT = join(__dirname, "..");
const SOURCES = ["app", "components", "lib", "messages", "proxy.ts", "next.config.ts"];
// the files a browser downloads, present after `npm run build`
const BUILT = [join(".next", "static")];

function files(path: string): string[] {
  if (!existsSync(path)) return [];
  if (statSync(path).isFile()) return [path];
  return readdirSync(path).flatMap((name) => files(join(path, name)));
}

describe("secrets", () => {
  it("never appear in web source or in the files sent to the browser", () => {
    const found = [...SOURCES, ...BUILT]
      .flatMap((entry) => files(join(ROOT, entry)))
      .filter((file) => FORBIDDEN.some((pattern) => pattern.test(readFileSync(file, "utf8"))));
    expect(found).toEqual([]);
  });
});
