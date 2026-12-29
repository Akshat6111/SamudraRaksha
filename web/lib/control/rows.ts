// Turns database rows into what the control room shows. Pure, so it is tested without a database.

import type { BoatStatus } from "@/components/ui/status-tag";
import type { LngLat } from "@/lib/map/geometry";
import type { TripStatus } from "@/lib/trips/types";

import type { Harbour, Job, SearchCase, Vessel } from "./types";

export type Geometry =
  { type: "Point"; coordinates: LngLat } | { type: "Polygon"; coordinates: LngLat[][] };

export type HarbourRow = { name: string; state: string; geom: Geometry };

export type CaseRow = {
  id: string;
  status: "open" | "closed";
  opened_for: SearchCase["openedFor"];
  opened_at: string;
  closed_at: string | null;
  family_reported_at: string | null;
  lkp: Geometry;
  lkp_time: string;
  drift_start_latest: string | null;
  lkp_source: SearchCase["startSource"];
};

export type TripRow = {
  id: string;
  status: TripStatus;
  crew_count: number;
  depart_at: string;
  expected_return_at: string;
  returned_at: string | null;
  boat: {
    id: string;
    reg_no: string;
    name: string;
    type: string;
    owner: { name: string } | null;
    harbour: HarbourRow | null;
  };
  harbour: HarbourRow;
  trip_fixes: { at: string; geom: Geometry }[];
  cases: CaseRow[];
};

/** The corners of a geometry, without a polygon's repeated last one. */
export function ringOf(geometry: Geometry): LngLat[] {
  if (geometry.type === "Point") return [geometry.coordinates];
  return geometry.coordinates[0].slice(0, -1);
}

export const toHarbour = (row: HarbourRow): Harbour => ({
  name: row.name,
  region: row.state === "Odisha" ? "odisha" : "andhra",
  at: ringOf(row.geom)[0],
});

function toCase(row: CaseRow): SearchCase {
  return {
    id: row.id,
    open: row.status === "open",
    openedFor: row.opened_for,
    openedAt: row.opened_at,
    closedAt: row.closed_at,
    familyReportedAt: row.family_reported_at,
    start: ringOf(row.lkp),
    startTime: row.lkp_time,
    startLatest: row.drift_start_latest,
    startSource: row.lkp_source,
  };
}

const STATUS: Record<TripStatus, BoatStatus> = {
  at_sea: "sea",
  overdue: "overdue",
  returned: "safe",
  cancelled: "cancelled",
};

function toVessel(row: TripRow): Vessel {
  const cases = [...row.cases].sort((a, b) => Date.parse(b.opened_at) - Date.parse(a.opened_at));
  const found = cases.find((c) => c.status === "open") ?? cases[0];
  const fix = row.trip_fixes[0];
  return {
    boatId: row.boat.id,
    regNo: row.boat.reg_no,
    name: row.boat.name,
    kind: row.boat.type,
    owner: row.boat.owner?.name ?? "",
    harbour: toHarbour(row.harbour),
    tripId: row.id,
    tripStatus: row.status,
    status: STATUS[row.status],
    crew: row.crew_count,
    departAt: row.depart_at,
    dueAt: row.expected_return_at,
    returnedAt: row.returned_at,
    lastFix: fix ? { at: fix.at, position: ringOf(fix.geom)[0] } : null,
    search: found ? toCase(found) : null,
  };
}

/** Late boats first, then open cases, then the rest. */
function rank(v: Vessel): number {
  if (v.status === "overdue") return 0;
  if (v.search?.open) return 1;
  return { sea: 2, safe: 3, cancelled: 4, overdue: 0 }[v.status];
}

/** One row a boat: the trip with an open case, else its newest trip. */
export function toVessels(rows: TripRow[]): Vessel[] {
  const chosen = new Map<string, Vessel>();
  for (const vessel of rows.map(toVessel)) {
    const kept = chosen.get(vessel.boatId);
    const wins =
      !kept ||
      (vessel.search?.open && !kept.search?.open) ||
      (!!vessel.search?.open === !!kept.search?.open &&
        Date.parse(vessel.departAt) > Date.parse(kept.departAt));
    if (wins) chosen.set(vessel.boatId, vessel);
  }
  return [...chosen.values()].sort(
    (a, b) => rank(a) - rank(b) || Date.parse(a.dueAt) - Date.parse(b.dueAt),
  );
}

/** The newest run of any kind, and the newest finished one. */
export function runsOf(jobs: Job[]): { latest: Job | null; done: Job | null } {
  const newest = [...jobs].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const done = jobs
    .filter((job) => job.status === "done")
    .sort((a, b) => b.finishedOrder - a.finishedOrder);
  return { latest: newest[0] ?? null, done: done[0] ?? null };
}
