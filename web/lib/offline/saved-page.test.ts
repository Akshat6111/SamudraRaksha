import { afterEach, describe, expect, it, vi } from "vitest";

import { assetsIn, forgetTeamPage, saveTeamPage } from "./saved-page";

const HTML = `<script src="/_next/static/chunks/a.js"></script>
<script src="/_next/static/chunks/old.js" noModule=""></script>
<link href="/_next/static/chunks/s.css" rel="stylesheet">`;

/** Just enough of the browser's caches for these tests. */
function fakeCaches() {
  const stores = new Map<string, Map<string, Response>>();
  const open = async (name: string) => {
    const store = stores.get(name) ?? new Map<string, Response>();
    stores.set(name, store);
    return {
      match: async (url: string) => store.get(url),
      put: async (url: string, reply: Response) => void store.set(url, reply),
      keys: async () => [...store.keys()].map((url) => ({ url: `http://site${url}` })),
      delete: async ({ url }: { url: string }) => store.delete(new URL(url).pathname),
    };
  };
  return { stores, open, delete: async (name: string) => stores.delete(name) };
}

function setUp(missing: string[] = []) {
  const caches = fakeCaches();
  vi.stubGlobal("caches", caches);
  vi.stubGlobal("fetch", async (url: string) => {
    if (missing.includes(url)) return new Response("", { status: 404 });
    return url === "/team"
      ? new Response(HTML, { headers: { "content-type": "text/html" } })
      : new Response("file");
  });
  const names = (name: string) => [...(caches.stores.get(name)?.keys() ?? [])].sort();
  return { caches, names };
}

const LOADED = ["/_next/static/chunks/a.js", "/_next/static/media/map.js"];
const WORKER = "/_next/static/media/worker.mjs";

afterEach(() => vi.unstubAllGlobals());

describe("assetsIn", () => {
  it("leaves out the script for old browsers", () => {
    expect(assetsIn(HTML)).toEqual(["/_next/static/chunks/a.js", "/_next/static/chunks/s.css"]);
  });
});

describe("saveTeamPage", () => {
  it("keeps the page with everything it names, has loaded and needs", async () => {
    const { names } = setUp();
    expect(await saveTeamPage(LOADED, [WORKER])).toBe(true);
    expect(names("sr-pages")).toEqual(["/team"]);
    expect(names("sr-team-files")).toEqual(
      [...LOADED, "/_next/static/chunks/s.css", WORKER].sort(),
    );
  });

  it("saves no page when a file cannot be had", async () => {
    const { names } = setUp([WORKER]);
    await expect(saveTeamPage(LOADED, [WORKER])).rejects.toThrow("404");
    expect(names("sr-pages")).toEqual([]);
  });

  it("keeps the last good copy when the site was updated under the open page", async () => {
    const { names } = setUp();
    await saveTeamPage(LOADED, [WORKER]);
    const before = names("sr-team-files");
    expect(await saveTeamPage(["/_next/static/chunks/other.js"])).toBe(true);
    expect(names("sr-team-files")).toEqual(before);
  });

  it("removes the files of the version it replaces", async () => {
    const { caches, names } = setUp();
    await (await caches.open("sr-team-files")).put("/_next/static/old.js", new Response("x"));
    await saveTeamPage(LOADED);
    expect(names("sr-team-files")).not.toContain("/_next/static/old.js");
    await forgetTeamPage();
    expect(names("sr-team-files")).toEqual([]);
  });
});
