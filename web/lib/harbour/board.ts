// The harbour officer's list of today's boats. The same shape serves the demo and real trips.

import { sameIndianDay } from "@/lib/trips/logic";

export type BoardStatus = "sea" | "back" | "late";

export type BoardBoat = {
  id: string;
  reg: string;
  /** names in the demo; the database holds only a head count */
  crew: string | number;
  departAt: string;
  dueAt: string;
  status: BoardStatus;
  lastFix?: { at: string; lat: number; lon: number };
};

export type BoardTab = "left" | "sea" | "back" | "late";

export const BOARD_TABS: readonly BoardTab[] = ["left", "sea", "back", "late"];

/** "Left today" leaves out boats that sailed on an earlier day. */
export function inTab(boat: BoardBoat, tab: BoardTab, now: number): boolean {
  return tab === "left" ? sameIndianDay(Date.parse(boat.departAt), now) : boat.status === tab;
}

/** The boats of one tab: late ones first, then by when they are due. */
export function boardRows(boats: BoardBoat[], tab: BoardTab, now: number): BoardBoat[] {
  return boats
    .filter((boat) => inTab(boat, tab, now))
    .sort(
      (a, b) =>
        Number(b.status === "late") - Number(a.status === "late") ||
        Date.parse(a.dueAt) - Date.parse(b.dueAt),
    );
}

export type BoardTripRow = {
  id: string;
  status: string;
  crew_count: number;
  depart_at: string;
  expected_return_at: string;
  returned_at: string | null;
  boat: { reg_no: string } | null;
  trip_fixes: { at: string; geom: { coordinates: [number, number] } }[];
};

const STATUS: Record<string, BoardStatus> = { at_sea: "sea", overdue: "late", returned: "back" };

/**
 * Database trips as board rows: every boat still out, and those that left or came back today.
 * Planned and cancelled trips are not at this harbour's quay or at sea, so they are left out.
 */
export function toBoard(rows: BoardTripRow[], now: number): BoardBoat[] {
  const today = (at: string | null) => at !== null && sameIndianDay(Date.parse(at), now);
  return rows.flatMap((row) => {
    const status = STATUS[row.status];
    if (!status || (status === "back" && !today(row.depart_at) && !today(row.returned_at))) {
      return [];
    }
    const fix = row.trip_fixes[0];
    return {
      id: row.id,
      reg: row.boat?.reg_no ?? "?",
      crew: row.crew_count,
      departAt: row.depart_at,
      dueAt: row.expected_return_at,
      status,
      lastFix: fix && {
        at: fix.at,
        lon: fix.geom.coordinates[0],
        lat: fix.geom.coordinates[1],
      },
    };
  });
}
