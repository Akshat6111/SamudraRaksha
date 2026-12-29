// What a search team's phone keeps: saved map pieces, the zone, reports waiting to be sent and
// the sweep being recorded.

import { type IDBPDatabase, openDB } from "idb";

export type StoreName = "kv" | "ranges" | "reports";

let opened: Promise<IDBPDatabase> | undefined;

export function teamDb(): Promise<IDBPDatabase> {
  opened ??= openDB("sr-team", 1, {
    upgrade(db) {
      db.createObjectStore("kv");
      db.createObjectStore("ranges");
      db.createObjectStore("reports", { keyPath: "id" });
    },
  });
  return opened;
}

export const kv = {
  get: async <T>(key: string) => (await teamDb()).get("kv", key) as Promise<T | undefined>,
  put: async (key: string, value: unknown) => void (await (await teamDb()).put("kv", value, key)),
  delete: async (key: string) => (await teamDb()).delete("kv", key),
};
