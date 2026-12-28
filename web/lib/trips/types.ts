// What the fisher and family screens show. Real and demo data both come in this shape.

import type { LngLat } from "@/lib/map/geometry";

export type Boat = {
  id: string;
  regNo: string;
  name: string;
  harbour: { id: string; name: string; at: LngLat };
};

export type TripStatus = "at_sea" | "overdue" | "returned" | "cancelled";

export type Trip = {
  id: string;
  boatId: string;
  status: TripStatus;
  crew: number;
  departAt: string;
  dueAt: string;
  returnedAt: string | null;
  lastFix: { at: string; position: LngLat } | null;
};

/** The search case of a trip, as far as a family or owner may read it. */
export type CaseInfo = { openedAt: string; reportedAt: string | null };

export type NewTrip = { boatId: string; crew: number; dueAt: string; area: LngLat[] | null };

export const REPORT_REASONS = ["called_for_help", "bad_weather", "no_contact", "other"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
export type Report = { reason: ReportReason; note: string };
