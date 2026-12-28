// Made-up boats, trips and positions for the fisher and family demo. None of this is real, and
// nothing here reads or writes any server.

import type { LngLat } from "@/lib/map/geometry";
import type { Boat, CaseInfo, NewTrip, Trip } from "@/lib/trips/types";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

// town points from supabase/seed/harbours.csv
const HARBOURS = [
  { id: "kakinada", name: "Kakinada", at: [82.26543, 16.95107] as LngLat },
  { id: "uppada", name: "Uppada", at: [82.3338, 17.08127] as LngLat },
  { id: "visakhapatnam", name: "Visakhapatnam", at: [83.29164, 17.71557] as LngLat },
];

/** The demo fisher owns ten boats, as the seeded demo account does. */
export const DEMO_BOATS: Boat[] = Array.from({ length: 10 }, (_, i) => ({
  id: `demo-${i}`,
  regNo: `DEMO-${String(2 * i + 1).padStart(3, "0")}`,
  name: `Demo Boat ${2 * i + 1}`,
  harbour: HARBOURS[i % HARBOURS.length],
}));

/** Made-up sea conditions for each level of the demo card. */
export const DEMO_SEA = {
  safe: { waves: "0.8 m", wind: "14 km/h" },
  careful: { waves: "1.9 m", wind: "31 km/h" },
  danger: { waves: "3.2 m", wind: "52 km/h" },
};

/** A made-up spot at sea, south-east of the harbour. */
const offshore = ([lon, lat]: LngLat): LngLat => [lon + 0.28, lat - 0.14];
const iso = (time: number) => new Date(time).toISOString();

export function demoStart({ boatId, crew, dueAt }: NewTrip, now: number): Trip {
  const boat = DEMO_BOATS.find((b) => b.id === boatId)!;
  return {
    id: `trip-${now}`,
    boatId,
    status: "at_sea",
    crew,
    departAt: iso(now),
    dueAt,
    returnedAt: null,
    lastFix: { at: iso(now - 2 * MINUTE), position: offshore(boat.harbour.at) },
  };
}

export type DemoScene = "sea" | "late" | "safe";

/** The family demo's boat in one of three states. */
export function demoScene(scene: DemoScene, now: number): { trip: Trip; search: CaseInfo | null } {
  const boat = DEMO_BOATS[0];
  const due = scene === "sea" ? now + 4 * HOUR : now - 45 * MINUTE;
  const trip: Trip = {
    id: `scene-${scene}`,
    boatId: boat.id,
    status: scene === "sea" ? "at_sea" : scene === "late" ? "overdue" : "returned",
    crew: 4,
    departAt: iso(now - 7 * HOUR),
    dueAt: iso(due),
    returnedAt: scene === "safe" ? iso(now - 5 * MINUTE) : null,
    lastFix: { at: iso(now - 95 * MINUTE), position: offshore(boat.harbour.at) },
  };
  const search = scene === "late" ? { openedAt: iso(now - 15 * MINUTE), reportedAt: null } : null;
  return { trip, search };
}
