// What the phone keeps for use with no signal: the "No connection" page for everyone, and for a
// search team its own page and the files that page uses. Used by the page and by the service
// worker, so it touches only `fetch` and `caches`.

export const PAGES = "sr-pages";
export const TEAM_PAGE = "/team";
export const OFFLINE_PAGE = "/offline";
const SHELL = "sr-shell";
const TEAM_FILES = "sr-team-files";

/** The built files a page asks for. Old-browser scripts (`nomodule`) are left out. */
export const assetsIn = (html: string): string[] => [
  ...new Set(
    html
      .replace(/<script\b[^>]*\bnomodule\b[^>]*>/gi, "")
      .match(/\/_next\/static\/[^"'\\\s)]+?\.(?:js|css|woff2)/g) ?? [],
  ),
];

async function fetchPage(path: string): Promise<Response | null> {
  const reply = await fetch(path, { cache: "no-store", headers: { Accept: "text/html" } });
  const type = reply.headers.get("content-type") ?? "";
  // a redirect means this is not the page asked for, for example after signing out
  return reply.ok && !reply.redirected && type.includes("text/html") ? reply : null;
}

/**
 * Leaves exactly these files in the named cache, and fails if one cannot be had. Nothing is
 * removed until all of them are there. Built files have their contents in their name, so one
 * already kept, or in the browser's own cache, is not downloaded again.
 */
async function keep(name: string, files: string[]) {
  const cache = await caches.open(name);
  await Promise.all(
    files.map(async (url) => {
      if (await cache.match(url, { ignoreVary: true })) return;
      const reply = await fetch(url);
      if (!reply.ok) throw new Error(`${url}: HTTP ${reply.status}`);
      await cache.put(url, reply);
    }),
  );
  const wanted = new Set(files);
  for (const request of await cache.keys()) {
    const { pathname, search } = new URL(request.url, "http://site");
    if (!wanted.has(pathname + search)) await cache.delete(request);
  }
}

/** The files of the "No connection" page. */
export async function saveShell(): Promise<void> {
  const reply = await fetchPage(OFFLINE_PAGE);
  if (!reply) throw new Error("the offline page could not be read");
  await keep(SHELL, assetsIn(await reply.text()));
}

/**
 * Saves the team page and its files, and says whether it can be opened with no signal. `loaded`
 * is every built file the open page has used; `extra` is what it cannot list itself. The last
 * good copy stays until the new one is complete.
 */
export async function saveTeamPage(loaded: string[], extra: string[] = []): Promise<boolean> {
  const reply = await fetchPage(TEAM_PAGE);
  if (!reply) return false;
  const named = assetsIn(await reply.clone().text());
  const have = new Set(loaded);
  // a script this page never ran means the site was updated under it: its file list is stale
  if (named.some((url) => url.endsWith(".js") && !have.has(url))) {
    return Boolean(await savedTeamPage());
  }
  await keep(TEAM_FILES, [...new Set([...named, ...loaded, ...extra])]);
  await (await caches.open(PAGES)).put(TEAM_PAGE, reply);
  return true;
}

export const savedTeamPage = async () => (await caches.open(PAGES)).match(TEAM_PAGE);

export const forgetTeamPage = async () => {
  await caches.delete(PAGES);
  await caches.delete(TEAM_FILES);
};
