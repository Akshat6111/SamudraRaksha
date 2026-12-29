import "server-only";

// The officer's own harbour and its trips, read as the officer. Row-level security already limits
// trips to that harbour; nothing here writes.

import { serverClient } from "@/lib/supabase/server";

import { type BoardBoat, type BoardTripRow, toBoard } from "./board";

const TRIP = `id, status, crew_count, depart_at, expected_return_at, returned_at,
  boat:boats(reg_no), trip_fixes(at, geom)`;

export type Harbour = { name: string; boats: BoardBoat[] };

/** Null when the account has no harbour assigned. */
export async function loadHarbour(officerId: string, now: number): Promise<Harbour | null> {
  const db = await serverClient();
  const profile = await db
    .from("profiles")
    .select("harbour:harbours(id, name)")
    .eq("id", officerId)
    .maybeSingle();
  if (profile.error) throw new Error(profile.error.message);
  const harbour = (profile.data as unknown as { harbour: { id: string; name: string } | null })
    ?.harbour;
  if (!harbour) return null;

  const trips = () =>
    db
      .from("trips")
      .select(TRIP)
      .eq("harbour_id", harbour.id)
      .order("at", { referencedTable: "trip_fixes", ascending: false })
      .limit(1, { referencedTable: "trip_fixes" });
  const since = new Date(now - 24 * 3_600_000).toISOString();
  const replies = await Promise.all([
    trips().in("status", ["at_sea", "overdue"]),
    trips().eq("status", "returned").gte("returned_at", since),
  ]);
  const rows = replies.flatMap((reply) => {
    if (reply.error) throw new Error(reply.error.message);
    return reply.data as unknown as BoardTripRow[];
  });
  return { name: harbour.name, boats: toBoard(rows, now) };
}
