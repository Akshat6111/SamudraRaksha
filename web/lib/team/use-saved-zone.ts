"use client";

import { useEffect, useRef, useState } from "react";

import type { TeamZone } from "@/lib/control/team";
import { SAVED_FILES, savedBox, SavedSource, saveMap } from "@/lib/map/saved-tiles";
import { mapProtocol } from "@/lib/map/protocol";
import { tilesBase } from "@/lib/map/style";
import { mapWorkerUrl } from "@/lib/map/worker";
import { registerWorker } from "@/lib/offline/register";
import { saveTeamPage } from "@/lib/offline/saved-page";

import { dropZone, keepZone, type SavedZone, savedZone } from "./store";

/** Saving for offline use has not finished, has worked, or has not worked. */
export type Saving = "saving" | "saved" | "failed";

const WORKER_WAIT_MS = 30_000;

async function savePage(): Promise<boolean> {
  if (!("serviceWorker" in navigator)) return false;
  const late = new Promise<false>((done) => setTimeout(done, WORKER_WAIT_MS, false));
  const ready = navigator.serviceWorker.ready.then(() => true);
  if (!(await Promise.race([ready, late]))) return false;
  // the map's library is loaded only when a map is shown: it has to be in the list below
  await import("maplibre-gl");
  // the bundler gives the worker's address without the site's own part
  const path = (url: string) => {
    const full = new URL(url, window.location.origin);
    return full.pathname + full.search;
  };
  const loaded = performance
    .getEntriesByType("resource")
    .map((entry) => path(entry.name))
    .filter((url) => url.startsWith("/_next/static/"));
  return saveTeamPage(loaded, [path(mapWorkerUrl())]);
}

/** Lets the map read what was saved. It must be done before a map is made. */
async function readSavedMap() {
  const [protocol, { PMTiles }] = await Promise.all([mapProtocol(), import("pmtiles")]);
  for (const file of SAVED_FILES) {
    protocol.add(new PMTiles(new SavedSource(`${tilesBase()}/${file.name}`)));
  }
}

/**
 * Keeps a copy of the zone, the map around it and this page on the phone. `fresh` is what the
 * server last said; null while it has not answered.
 */
export function useSavedZone(userId: string, fresh: { zone: TeamZone | null } | null) {
  const [saved, setSaved] = useState<SavedZone | null>(null);
  const [looked, setLooked] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const [saving, setSaving] = useState<Saving>("saving");
  const [moved, setMoved] = useState(false);
  // one save at a time, in the order the zones arrived
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const pageSaved = useRef(false);

  useEffect(() => {
    if ("serviceWorker" in navigator) void registerWorker().catch(() => {});
    // asks the browser not to clear this site's data when space runs short; it may say no
    void navigator.storage?.persist?.().catch(() => {});
    void readSavedMap().finally(() => setMapReady(true));
    void savedZone(userId)
      .then((found) => setSaved((now) => now ?? found ?? null))
      .catch(() => {})
      .finally(() => setLooked(true));
  }, [userId]);

  useEffect(() => {
    if (!fresh) return;
    const { zone } = fresh;
    chain.current = chain.current
      .then(async () => {
        const before = await savedZone(userId);
        if (!zone) {
          await dropZone(userId);
          setSaved(null);
          return;
        }
        if (before && before.zone.id !== zone.id) setMoved(true);
        const same = before && JSON.stringify(before.zone.corners) === JSON.stringify(zone.corners);
        let next: SavedZone = {
          zone,
          checkedAt: Date.now(),
          mapAt: same ? before.mapAt : null,
          mapBytes: same ? before.mapBytes : 0,
        };
        await keepZone(userId, next);
        setSaved(next);
        if (!next.mapAt) {
          setSaving("saving");
          const mapBytes = await saveMap(tilesBase(), savedBox(zone.corners));
          next = { ...next, mapAt: Date.now(), mapBytes };
          await keepZone(userId, next);
          setSaved(next);
        }
        pageSaved.current ||= await savePage();
        setSaving(pageSaved.current ? "saved" : "failed");
      })
      .catch((error) => {
        console.warn("the zone could not be saved for offline use", error);
        setSaving("failed");
      });
  }, [userId, fresh]);

  return { saved, looked, mapReady, saving, moved };
}
