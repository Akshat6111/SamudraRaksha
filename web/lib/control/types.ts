import type { BoatStatus } from "@/components/ui/status-tag";
import type { LngLat } from "@/lib/map/geometry";
import type { TripStatus } from "@/lib/trips/types";

export type Region = "andhra" | "odisha";

export type Harbour = { name: string; region: Region; at: LngLat };

export type SearchCase = {
  id: string;
  open: boolean;
  openedFor: "overdue" | "family_concern";
  openedAt: string;
  closedAt: string | null;
  familyReportedAt: string | null;
  /** where the drift starts: a point, or the corners of the planned area */
  start: LngLat[];
  startTime: string;
  /** set when nobody knows when the boat began to drift */
  startLatest: string | null;
  startSource: "last_fix" | "planned_area" | "harbour" | null;
};

export type Vessel = {
  /** the boat: one row of the list */
  boatId: string;
  regNo: string;
  name: string;
  kind: string;
  owner: string;
  harbour: Harbour;
  tripId: string;
  tripStatus: TripStatus;
  status: BoatStatus;
  crew: number;
  departAt: string;
  dueAt: string;
  returnedAt: string | null;
  lastFix: { at: string; position: LngLat } | null;
  search: SearchCase | null;
};

export type Fleet = { harbours: Harbour[]; vessels: Vessel[] };

export type Job = {
  id: string;
  status: "queued" | "running" | "done" | "failed";
  error: string | null;
  createdAt: string;
  finishedOrder: number;
};

export type CaseAlert = {
  id: string;
  kind: string;
  at: string;
  sent: boolean;
  name: string;
  role: string;
};

export type Zone = {
  id: string;
  teamId: string;
  team: string;
  letter: string;
  /** open ring */
  corners: LngLat[];
  pod: number | null;
  success: number | null;
  searchAt: string | null;
  searched: boolean;
  createdAt: string;
};

export type Report = {
  id: string;
  kind: "sortie" | "sighting";
  at: string;
  createdAt: string;
  by: string;
  team: string | null;
  withdrawnAt: string | null;
  /** the searched ring, or the sighting's one point */
  points: LngLat[];
  /** of a sighting */
  seen?: "boat" | "debris" | "other";
  photo?: string | null;
};

export type Audit = { at: string; action: string; reason: string; by: string };

export type CaseDetail = {
  jobs: Job[];
  alerts: CaseAlert[];
  zones: Zone[];
  reports: Report[];
  audit: Audit[];
  teams: { id: string; name: string }[];
  /** paths the teams' phones recorded, in unbroken pieces */
  swept: LngLat[][];
};
