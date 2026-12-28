// Turns database rows into what the screens show, and screen values into rows.

import type { LngLat } from "@/lib/map/geometry";

import { isOpen } from "./logic";
import type { Boat, CaseInfo, Trip, TripStatus } from "./types";

type Point = { coordinates: LngLat };

export type TripRow = {
  id: string;
  boat_id: string;
  status: TripStatus;
  crew_count: number;
  depart_at: string;
  expected_return_at: string;
  returned_at: string | null;
  trip_fixes: { at: string; geom: Point }[];
  cases: { status: "open" | "closed"; opened_at: string; family_reported_at: string | null }[];
};

export type BoatRow = {
  id: string;
  reg_no: string;
  name: string;
  harbour: { id: string; name: string; geom: Point } | null;
  trips: TripRow[];
};

export type Live = {
  boats: Boat[];
  /** the latest trip of each boat that has one */
  trips: Trip[];
  /** by trip id */
  cases: Record<string, CaseInfo>;
};

function toTrip(row: TripRow): Trip {
  const fix = row.trip_fixes[0];
  return {
    id: row.id,
    boatId: row.boat_id,
    status: row.status,
    crew: row.crew_count,
    departAt: row.depart_at,
    dueAt: row.expected_return_at,
    returnedAt: row.returned_at,
    lastFix: fix ? { at: fix.at, position: fix.geom.coordinates } : null,
  };
}

/** The open case; once a trip is over, the last one it had. */
function caseOf(row: TripRow, trip: Trip): CaseInfo | null {
  const newest = [...row.cases].sort((a, b) => Date.parse(b.opened_at) - Date.parse(a.opened_at));
  const found = newest.find((c) => c.status === "open") ?? (isOpen(trip) ? undefined : newest[0]);
  return found ? { openedAt: found.opened_at, reportedAt: found.family_reported_at } : null;
}

export function toLive(rows: BoatRow[]): Live {
  const live: Live = { boats: [], trips: [], cases: {} };
  for (const row of rows) {
    // a trip must leave from a harbour, so a boat without one cannot be shown
    if (!row.harbour) continue;
    const { id, name, geom } = row.harbour;
    live.boats.push({
      id: row.id,
      regNo: row.reg_no,
      name: row.name,
      harbour: { id, name, at: geom.coordinates },
    });
    for (const tripRow of row.trips.slice(0, 1)) {
      const trip = toTrip(tripRow);
      live.trips.push(trip);
      const search = caseOf(tripRow, trip);
      if (search) live.cases[trip.id] = search;
    }
  }
  return live;
}

export const pointText = ([lon, lat]: LngLat) => `SRID=4326;POINT(${lon} ${lat})`;

/** A polygon's corners, closed, in the form the database reads. */
export const polygonText = (corners: LngLat[]) =>
  `SRID=4326;POLYGON((${[...corners, corners[0]].map(([lon, lat]) => `${lon} ${lat}`).join(",")}))`;
