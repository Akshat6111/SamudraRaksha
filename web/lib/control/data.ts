// What the control room reads and does, as the signed-in controller. Row-level security applies.

import type { LngLat } from "@/lib/map/geometry";
import { browserClient } from "@/lib/supabase/client";
import { lines } from "@/lib/team/track";

import { type Geometry, type HarbourRow, ringOf, toHarbour, toVessels, type TripRow } from "./rows";
import type { CaseDetail, Fleet } from "./types";

/** Boats that came back or cancelled stay on the list this long. */
const RECENT_MS = 24 * 3_600_000;

const TRIP = `id, status, crew_count, depart_at, expected_return_at, returned_at,
  boat:boats(id, reg_no, name, type, owner:profiles!boats_owner_id_fkey(name),
    harbour:harbours(name, state, geom)),
  harbour:harbours(name, state, geom),
  trip_fixes(at, geom),
  cases(id, status, opened_for, opened_at, closed_at, family_reported_at, lkp, lkp_time,
    drift_start_latest, lkp_source)`;

type Reply<T> = { data: unknown; error: { message: string } | null; rows?: T };

function rows<T>(reply: Reply<T>): T[] {
  if (reply.error) throw new Error(reply.error.message);
  return reply.data as T[];
}

function trips() {
  return browserClient()
    .from("trips")
    .select(TRIP)
    .order("at", { referencedTable: "trip_fixes", ascending: false })
    .limit(1, { referencedTable: "trip_fixes" });
}

export async function loadFleet(): Promise<Fleet> {
  const db = browserClient();
  const since = new Date(Date.now() - RECENT_MS).toISOString();
  const open = rows<{ trip_id: string }>(
    await db.from("cases").select("trip_id").eq("status", "open").eq("replay", false),
  ).map((c) => c.trip_id);
  const [out, recent, withCase, harbours] = await Promise.all([
    trips().in("status", ["at_sea", "overdue"]),
    trips()
      .in("status", ["returned", "cancelled"])
      .or(`returned_at.gte.${since},expected_return_at.gte.${since}`),
    trips().in("id", open),
    db.from("harbours").select("name, state, geom").order("name"),
  ]);
  const found = [out, recent, withCase].flatMap((reply) => rows<TripRow>(reply));
  const unique = [...new Map(found.map((trip) => [trip.id, trip])).values()];
  return {
    harbours: rows<HarbourRow>(harbours).map(toHarbour),
    vessels: toVessels(unique),
  };
}

type Named = { name: string; role?: string } | null;

export async function loadCase(caseId: string): Promise<CaseDetail> {
  const db = browserClient();
  const [jobs, alerts, zones, sorties, sightings, audit, teams, people, sweeps] = await Promise.all(
    [
      db
        .from("jobs")
        .select("id, status, error, created_at, finished_order")
        .eq("case_id", caseId)
        .eq("kind", "drift"),
      db
        .from("alerts")
        .select("id, kind, created_at, sent_at, person:profiles(name, role)")
        .eq("case_id", caseId)
        .order("created_at", { ascending: false }),
      db
        .from("assignments")
        .select(
          "id, team_id, zone, area, pod, success, search_at, status, created_at, team:teams(name)",
        )
        .eq("case_id", caseId)
        .neq("status", "cancelled")
        .order("zone"),
      db
        .from("search_sorties")
        .select("id, team_id, corners, done_at, created_at, reported_by, withdrawn_at")
        .eq("case_id", caseId),
      db
        .from("sightings")
        .select(
          "id, team_id, geom, seen_at, kind, photo_path, created_at, reported_by, withdrawn_at",
        )
        .eq("case_id", caseId),
      db.from("audit_log").select("at, actor, action, reason").eq("case_id", caseId),
      db.from("teams").select("id, name").order("name"),
      db.from("profiles").select("id, name"),
      db.from("sweeps").select("track").eq("case_id", caseId).order("created_at"),
    ],
  );
  const teamList = rows<{ id: string; name: string }>(teams);
  const teamName = new Map(teamList.map((t) => [t.id, t.name]));
  const personName = new Map(rows<{ id: string; name: string }>(people).map((p) => [p.id, p.name]));
  type ReportRow = {
    id: string;
    team_id: string | null;
    created_at: string;
    reported_by: string;
    withdrawn_at: string | null;
  };
  const report = (row: ReportRow) => ({
    id: row.id,
    createdAt: row.created_at,
    by: personName.get(row.reported_by) ?? "",
    team: row.team_id ? (teamName.get(row.team_id) ?? null) : null,
    withdrawnAt: row.withdrawn_at,
  });
  return {
    jobs: rows<{
      id: string;
      status: CaseDetail["jobs"][number]["status"];
      error: string | null;
      created_at: string;
      finished_order: number;
    }>(jobs).map((j) => ({
      id: j.id,
      status: j.status,
      error: j.error,
      createdAt: j.created_at,
      finishedOrder: j.finished_order,
    })),
    alerts: rows<{
      id: string;
      kind: string;
      created_at: string;
      sent_at: string | null;
      person: Named;
    }>(alerts).map((a) => ({
      id: a.id,
      kind: a.kind,
      at: a.created_at,
      sent: a.sent_at !== null,
      name: a.person?.name ?? "",
      role: a.person?.role ?? "public",
    })),
    zones: rows<{
      id: string;
      team_id: string;
      zone: string | null;
      area: Geometry | null;
      pod: number | null;
      success: number | null;
      search_at: string | null;
      status: string;
      created_at: string;
      team: Named;
    }>(zones).flatMap((z) =>
      z.area
        ? [
            {
              id: z.id,
              teamId: z.team_id,
              team: z.team?.name ?? "",
              letter: z.zone ?? "•",
              corners: ringOf(z.area),
              pod: z.pod,
              success: z.success,
              searchAt: z.search_at,
              searched: z.status === "done",
              createdAt: z.created_at,
            },
          ]
        : [],
    ),
    reports: [
      ...rows<ReportRow & { corners: [number, number][]; done_at: string }>(sorties).map((s) => ({
        ...report(s),
        kind: "sortie" as const,
        at: s.done_at,
        points: s.corners.map(([lat, lon]): LngLat => [lon, lat]),
      })),
      ...rows<
        ReportRow & {
          geom: Geometry;
          seen_at: string;
          kind: "boat" | "debris" | "other";
          photo_path: string | null;
        }
      >(sightings).map((s) => ({
        ...report(s),
        seen: s.kind,
        photo: s.photo_path,
        kind: "sighting" as const,
        at: s.seen_at,
        points: ringOf(s.geom),
      })),
    ],
    audit: rows<{ at: string; actor: string; action: string; reason: string }>(audit).map((a) => ({
      at: a.at,
      action: a.action,
      reason: a.reason,
      by: personName.get(a.actor) ?? "",
    })),
    teams: teamList,
    swept: rows<{ track: [number, number, number][][] }>(sweeps).flatMap((row) => lines(row.track)),
  };
}

/** A link to a sighting's photo that works for one minute. */
export async function photoLink(path: string): Promise<string | null> {
  const { data } = await browserClient().storage.from("sightings").createSignedUrl(path, 60);
  return data?.signedUrl ?? null;
}

export async function ownerPhone(boatId: string): Promise<string | null> {
  const { data, error } = await browserClient().rpc("owner_phone", { boat_id: boatId });
  if (error) throw new Error(error.message);
  return data as string | null;
}

export async function closeCase(
  caseId: string,
  outcome: "returned" | "cancelled",
): Promise<boolean> {
  const { error } = await browserClient().rpc("close_case", { case_id: caseId, outcome });
  return !error;
}

export async function reopenCase(caseId: string): Promise<boolean> {
  const { error } = await browserClient().rpc("reopen_case", { case_id: caseId });
  return !error;
}

export async function sendPlan(
  caseId: string,
  at: string,
  zones: {
    team_id: string;
    corners: [number, number][];
    pod: number;
    success: number;
    speed_kmh: number;
    hours: number;
    sweep_width_km: number;
  }[],
): Promise<boolean> {
  const { error } = await browserClient().rpc("send_plan", {
    case_id: caseId,
    search_at: at,
    zones,
  });
  return !error;
}

export type Notice = {
  id: string;
  kind: string;
  at: string;
  caseId: string | null;
  boat: string;
};

/** The controller's own newest alerts, for the bell. */
export async function loadNotices(userId: string): Promise<Notice[]> {
  const reply = await browserClient()
    .from("alerts")
    .select("id, kind, created_at, case_id, payload")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(20);
  return rows<{
    id: string;
    kind: string;
    created_at: string;
    case_id: string | null;
    payload: { reg_no?: string };
  }>(reply).map((a) => ({
    id: a.id,
    kind: a.kind,
    at: a.created_at,
    caseId: a.case_id,
    boat: a.payload.reg_no ?? "",
  }));
}
