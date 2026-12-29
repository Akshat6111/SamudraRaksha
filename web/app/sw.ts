/// <reference lib="webworker" />
// The service worker: the "No connection" page, the saved team page, and push alerts.
// Built by app/serwist/[path]/route.ts.

import { type PrecacheEntry, Serwist } from "serwist";

import { OFFLINE_PAGE, savedTeamPage, saveShell, TEAM_PAGE } from "../lib/offline/saved-page";

declare const self: ServiceWorkerGlobalScope & {
  __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
};

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  precacheOptions: { cleanupOutdatedCaches: true },
  skipWaiting: true,
  clientsClaim: true,
});

/** how long a weak signal may hold up the team page before the saved one is shown */
const WAIT_MS = 6_000;

const noConnection = async () => (await serwist.matchPrecache(OFFLINE_PAGE)) ?? Response.error();

async function open(request: Request, path: string): Promise<Response> {
  const saved = await savedTeamPage();
  try {
    const wait = saved && path === TEAM_PAGE ? AbortSignal.timeout(WAIT_MS) : undefined;
    return await fetch(request, { signal: wait });
  } catch {
    if (saved && path === TEAM_PAGE) return saved;
    // the app's start page, when opened from the Home Screen
    if (saved && (path === "/" || path === "/home")) {
      return Response.redirect(new URL(TEAM_PAGE, self.location.origin), 302);
    }
    return noConnection();
  }
}

// before Serwist's own listener, which must not answer a page a second time
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.mode !== "navigate" || url.origin !== self.location.origin) return;
  event.stopImmediatePropagation();
  event.respondWith(open(event.request, url.pathname));
});

self.addEventListener("install", (event) => event.waitUntil(saveShell()));

// built files have their contents in their name, so a saved copy is never out of date
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith("/_next/static/")) return;
  event.stopImmediatePropagation();
  event.respondWith(
    caches.match(event.request, { ignoreVary: true }).then((hit) => hit ?? fetch(event.request)),
  );
});

// sent by supabase/functions/send-push
self.addEventListener("push", (event) => {
  const { title, body, case_id, kind } = event.data!.json();
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: "/icon-192.png",
      tag: `${case_id}-${kind}`,
    }),
  );
});

// bring the app forward, or open it on the person's own screen
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window" }).then((open) => {
      return open.length ? open[0].focus() : self.clients.openWindow("/home");
    }),
  );
});

serwist.addEventListeners();
