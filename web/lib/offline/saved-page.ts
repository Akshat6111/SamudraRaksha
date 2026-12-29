// The search team's page as it was last opened with a signal. Used by the page and by the
// service worker, so it touches only `fetch` and `caches`.

export const PAGES = "sr-pages";
export const TEAM_PAGE = "/team";

/** The built files a page asks for. */
export const assetsIn = (html: string): string[] => [
  ...new Set(html.match(/\/_next\/static\/[^"'\\\s)]+?\.(?:js|css|woff2)/g) ?? []),
];

/**
 * Saves the team page, and says whether it can be opened with no signal. A page whose scripts
 * are not all on the phone yet is not saved: the last good one stays.
 */
export async function saveTeamPage(): Promise<boolean> {
  const reply = await fetch(TEAM_PAGE, { cache: "no-store", headers: { Accept: "text/html" } });
  const type = reply.headers.get("content-type") ?? "";
  // a redirect means this is not the team's page, for example after signing out
  if (!reply.ok || reply.redirected || !type.includes("text/html")) return false;
  const html = await reply.clone().text();
  const found = await Promise.all(assetsIn(html).map((url) => caches.match(url)));
  if (found.some((hit) => !hit)) return false;
  await (await caches.open(PAGES)).put(TEAM_PAGE, reply);
  return true;
}

export const savedTeamPage = async () => (await caches.open(PAGES)).match(TEAM_PAGE);

export const forgetTeamPage = () => caches.delete(PAGES);
