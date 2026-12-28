// Supabase as the signed-in person. Row-level security decides what comes back and what is saved.

import { browserClient } from "@/lib/supabase/client";

import type { Fix, Sent } from "./queue";
import { type BoatRow, type Live, pointText, polygonText, toLive } from "./rows";
import type { Boat, NewTrip, Report } from "./types";

const SHOWN = `id, reg_no, name, harbour:harbours(id, name, geom),
  trips(id, boat_id, status, crew_count, depart_at, expected_return_at, returned_at,
    trip_fixes(at, geom), cases(status, opened_at, family_reported_at))`;

/** The boats of an owner (give `ownerId`), or those a family member follows. */
export async function loadLive(ownerId?: string): Promise<Live> {
  let query = browserClient()
    .from("boats")
    .select(SHOWN)
    .order("reg_no")
    .in("trips.status", ["at_sea", "overdue", "returned", "cancelled"])
    .order("depart_at", { referencedTable: "trips", ascending: false })
    .limit(1, { referencedTable: "trips" })
    .order("at", { referencedTable: "trips.trip_fixes", ascending: false })
    .limit(1, { referencedTable: "trips.trip_fixes" });
  if (ownerId) query = query.eq("owner_id", ownerId);
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return toLive(data as unknown as BoatRow[]);
}

export type Started = { tripId: string; departAt: string } | "alreadyOut" | "failed";

export async function startTrip(boat: Boat, values: NewTrip): Promise<Started> {
  const departAt = new Date().toISOString();
  const { data, error } = await browserClient()
    .from("trips")
    .insert({
      boat_id: boat.id,
      harbour_id: boat.harbour.id,
      crew_count: values.crew,
      area: values.area && polygonText(values.area),
      depart_at: departAt,
      expected_return_at: values.dueAt,
    })
    .select("id")
    .single();
  // one open trip per boat
  if (error) return error.code === "23505" ? "alreadyOut" : "failed";
  return { tripId: data.id as string, departAt };
}

/** True only when the database says it changed the trip. */
export async function endTrip(tripId: string, returnedAt: string): Promise<boolean> {
  const { data, error } = await browserClient()
    .from("trips")
    .update({ status: "returned", returned_at: returnedAt })
    .eq("id", tripId)
    .select("id");
  return !error && data.length === 1;
}

export async function sendFixes(fixes: Fix[]): Promise<Sent> {
  const { error } = await browserClient()
    .from("trip_fixes")
    .upsert(
      fixes.map((fix) => ({ trip_id: fix.tripId, at: fix.at, geom: pointText(fix.position) })),
      { onConflict: "trip_id,at", ignoreDuplicates: true },
    );
  if (!error) return "saved";
  // not allowed (the trip is over, or not ours) or no such trip: asking again changes nothing
  return error.code === "42501" || error.code === "23503" ? "refused" : "retry";
}

export async function reportProblem(tripId: string, report: Report): Promise<boolean> {
  const { error } = await browserClient().rpc("report_problem", {
    trip_id: tripId,
    reason: report.reason,
    note: report.note.trim(),
  });
  return !error;
}
