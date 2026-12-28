// Rules shared by the fisher and family screens. No data access here.

import type { LngLat } from "@/lib/map/geometry";

import type { CaseInfo, Report, Trip } from "./types";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const IST = 5.5 * HOUR; // India has one time zone and no summer time

export const BACK_TIMES = ["16:00", "18:00", "21:00"] as const;
export const DAY_CHOICES = [0, 1, 2, 3] as const;
export const CREW = { least: 1, most: 60, usual: 4 };
export const AREA_KM = { least: 2, most: 40, step: 2, usual: 8 };
export const NOTE_LENGTH = 200;

/** The Indian calendar day of a moment, as whole days since 1970. */
const indianDay = (at: number) => Math.floor((at + IST) / DAY);

export const sameIndianDay = (a: number, b: number) => indianDay(a) === indianDay(b);

/** "HH:MM" in India, so many days after today, as an ISO time; null when it is not a time. */
export function backAt(now: number, days: number, time: string): string | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  if (!match) return null;
  const minutes = Number(match[1]) * 60 + Number(match[2]);
  return new Date((indianDay(now) + days) * DAY + minutes * 60_000 - IST).toISOString();
}

/** The first day and preset time still ahead. */
export function firstBackChoice(now: number): { days: number; time: string } {
  const time = BACK_TIMES.find((t) => Date.parse(backAt(now, 0, t)!) > now);
  return time ? { days: 0, time } : { days: 1, time: BACK_TIMES[0] };
}

/** A circle of `km` around a point, as the corners of a polygon (not repeated at the end). */
export function circle([lon, lat]: LngLat, km: number, corners = 32): LngLat[] {
  const dLat = km / 111.32;
  const dLon = dLat / Math.cos((lat * Math.PI) / 180);
  return Array.from({ length: corners }, (_, i): LngLat => {
    const angle = (2 * Math.PI * i) / corners;
    return [lon + dLon * Math.cos(angle), lat + dLat * Math.sin(angle)];
  });
}

export const isOpen = (trip: Trip | null): trip is Trip & { status: "at_sea" | "overdue" } =>
  trip?.status === "at_sea" || trip?.status === "overdue";

export const pastDue = (trip: Trip, now: number) => now > Date.parse(trip.dueAt);

export type FamilyState = "none" | "sea" | "late" | "safe" | "cancelled";

/** "Late" is the database's word for it: a trip inside its grace period is still at sea. */
export function familyState(trip: Trip | null): FamilyState {
  if (!trip) return "none";
  return { at_sea: "sea", overdue: "late", returned: "safe", cancelled: "cancelled" }[
    trip.status
  ] as FamilyState;
}

export type Event = {
  kind: "left" | "position" | "due" | "reported" | "caseOpened" | "back";
  at: string;
  /** still to come */
  ahead: boolean;
};

/** The trip so far, oldest first. */
export function timeline(trip: Trip, search: CaseInfo | null, now: number): Event[] {
  const moments: [Event["kind"], string | null | undefined][] = [
    ["left", trip.departAt],
    ["position", trip.lastFix?.at],
    ["due", trip.dueAt],
    ["reported", search?.reportedAt],
    ["caseOpened", search?.openedAt],
    ["back", trip.status === "returned" ? trip.returnedAt : null],
  ];
  return (
    moments
      .flatMap(([kind, at]) => (at ? [{ kind, at, ahead: Date.parse(at) > now }] : []))
      // leaving comes first whatever the clocks say: a phone's position can carry a time a few
      // seconds older than the trip
      .sort(
        (a, b) =>
          Number(b.kind === "left") - Number(a.kind === "left") ||
          Date.parse(a.at) - Date.parse(b.at),
      )
  );
}

/** A report can be sent: a reason, and words when the reason is "other". */
export function canSend({ reason, note }: { reason: Report["reason"] | null; note: string }) {
  if (!reason || note.trim().length > NOTE_LENGTH) return false;
  return reason !== "other" || note.trim() !== "";
}
