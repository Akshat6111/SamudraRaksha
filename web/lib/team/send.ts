// Sends one report, and says whether it is with the server, refused for good, or to be tried
// again. When unsure, it is tried again: the ids make a repeat harmless.

import { browserApi } from "@/lib/api/browser";
import { ApiError } from "@/lib/api/errors";
import { browserClient } from "@/lib/supabase/client";

import type { Outcome, Report } from "./outbox";

export function apiOutcome(error: unknown): Outcome {
  if (!(error instanceof ApiError)) return { retry: "failed" };
  if (error.problem === "notAllowed") return { refused: error.detail || "notAllowed" };
  if (error.problem !== "refused") return { retry: error.problem };
  // the case has no map yet: the control room can still make one
  if (error.detail.includes("no finished drift run")) return { retry: "notReady" };
  return { refused: error.detail || "refused" };
}

type DbError = { code?: string; statusCode?: string; message: string } | null;

/** A database or storage answer. Only a clear "no" is final. */
export function dbOutcome(error: DbError): Outcome {
  if (!error) return { sent: true };
  // already there: an earlier try got through but its answer did not
  if (error.code === "23505" || error.statusCode === "409") return { sent: true };
  if (error.code === "42501" || error.statusCode === "403") {
    // a code, not the database's own words: the report list puts it into words
    return { refused: "notAllowed" };
  }
  // 22…: bad input, 23…: a rule of the table
  if (/^2[23]/.test(error.code ?? "")) return { refused: "badData" };
  if (error.statusCode === "413" || error.statusCode === "415") return { refused: "badData" };
  return { retry: "failed" };
}

export const photoPath = (caseId: string, sightingId: string) => `${caseId}/${sightingId}.jpg`;

export async function sendReport(report: Report): Promise<Outcome> {
  if (!navigator.onLine) return { retry: "offline" };
  const db = browserClient();
  const { data } = await db.auth.getSession();
  // someone else's sign-in must not send this person's reports
  if (data.session?.user.id !== report.userId) return { retry: "signedOut" };
  const { body } = report;
  switch (body.kind) {
    case "nothing":
    case "sighting":
      try {
        await browserApi().updateSearch(
          body.kind === "nothing"
            ? {
                case_id: body.caseId,
                sorties: [{ id: report.id, area: body.area, pod: body.pod, done_at: body.at }],
              }
            : {
                case_id: body.caseId,
                sightings: [
                  {
                    id: report.id,
                    lon: body.position[0],
                    lat: body.position[1],
                    seen_at: body.at,
                    kind: body.seen,
                  },
                ],
              },
        );
        return { sent: true };
      } catch (error) {
        return apiOutcome(error);
      }
    case "sweep": {
      const { error } = await db.from("sweeps").insert({
        id: report.id,
        case_id: body.caseId,
        assignment_id: body.assignmentId,
        team_id: body.teamId,
        track: body.track,
        started_at: body.startedAt,
        finished_at: body.at,
      });
      return dbOutcome(error);
    }
    case "photo": {
      const path = photoPath(body.caseId, body.after);
      const { error } = await db.storage
        .from("sightings")
        .upload(path, new Blob([body.jpeg], { type: "image/jpeg" }), {
          contentType: "image/jpeg",
        });
      const uploaded = dbOutcome(error as DbError);
      if (!("sent" in uploaded)) return uploaded;
      const linked = await db.rpc("attach_photo", {
        case_id: body.caseId,
        sighting_id: body.after,
      });
      return dbOutcome(linked.error);
    }
  }
}
