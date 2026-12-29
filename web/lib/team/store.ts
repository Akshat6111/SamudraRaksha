// The phone's own copy of the reports and of the zone, in IndexedDB.

import type { TeamZone } from "@/lib/control/team";

import { kv, teamDb } from "./db";
import { createOutbox, type ReportStore } from "./outbox";

export const reportStore: ReportStore = {
  all: async () => (await teamDb()).getAll("reports"),
  get: async (id) => (await teamDb()).get("reports", id),
  put: async (report) => void (await (await teamDb()).put("reports", report)),
};

export const outbox = createOutbox(reportStore);

export type SavedZone = {
  zone: TeamZone;
  /** when the zone was last read from the server */
  checkedAt: number;
  /** when the map around it was saved, and its size; null until that has worked */
  mapAt: number | null;
  mapBytes: number;
};

export const savedZone = (userId: string) => kv.get<SavedZone>(`zone:${userId}`);
export const keepZone = (userId: string, saved: SavedZone) => kv.put(`zone:${userId}`, saved);
export const dropZone = (userId: string) => kv.delete(`zone:${userId}`);

/** On signing out: the zone and its map go. Reports and a sweep being recorded stay. */
export async function forgetZone(): Promise<void> {
  const db = await teamDb();
  for (const key of await db.getAllKeys("kv")) {
    if (String(key).startsWith("zone:")) await db.delete("kv", key);
  }
  await db.clear("ranges");
}
