// What a search team sees and sends. Row-level security limits it to their own team's cases.

import type { LngLat } from "@/lib/map/geometry";
import { browserClient } from "@/lib/supabase/client";
import type { Effort } from "@/lib/team/route";

import { type Geometry, ringOf } from "./rows";

export type TeamZone = {
  id: string;
  caseId: string;
  team: string;
  letter: string;
  boat: string;
  corners: LngLat[];
  pod: number;
  success: number;
  searchAt: string | null;
  searched: boolean;
  teamId: string;
  /** what the team was planned with; none for zones sent before it was kept */
  effort: Effort | null;
};

type Row = {
  id: string;
  case_id: string;
  zone: string | null;
  area: Geometry | null;
  pod: number | null;
  success: number | null;
  search_at: string | null;
  status: "assigned" | "done";
  team_id: string;
  speed_kmh: number | null;
  hours: number | null;
  sweep_width_km: number | null;
  team: { name: string } | null;
  case: { status: string; trip: { boat: { reg_no: string } | null } | null } | null;
};

/** The zone to search now: the newest open one, else the newest searched one. */
export async function loadTeamZone(): Promise<{ zone: TeamZone | null }> {
  const { data, error } = await browserClient()
    .from("assignments")
    .select(
      "id, case_id, team_id, zone, area, pod, success, search_at, status, " +
        "speed_kmh, hours, sweep_width_km, team:teams(name), " +
        "case:cases(status, trip:trips(boat:boats(reg_no)))",
    )
    .neq("status", "cancelled")
    .order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  const open = (data as unknown as Row[]).filter((r) => r.area && r.case?.status === "open");
  const row = open.find((r) => r.status === "assigned") ?? open[0];
  if (!row) return { zone: null };
  return {
    zone: {
      id: row.id,
      caseId: row.case_id,
      team: row.team?.name ?? "",
      letter: row.zone ?? "•",
      boat: row.case?.trip?.boat?.reg_no ?? "",
      corners: ringOf(row.area!),
      pod: row.pod ?? 0,
      success: row.success ?? 0,
      searchAt: row.search_at,
      searched: row.status === "done",
      teamId: row.team_id,
      effort:
        row.speed_kmh && row.hours && row.sweep_width_km
          ? { speedKmh: row.speed_kmh, hours: row.hours, widthKm: row.sweep_width_km }
          : null,
    },
  };
}
