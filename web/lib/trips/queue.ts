// GPS fixes wait here, on the phone, until the server has them.

import type { LngLat } from "@/lib/map/geometry";

export type Fix = { tripId: string; at: string; position: LngLat };

/** "refused" is the server saying it will never take these, so they are dropped. */
export type Sent = "saved" | "refused" | "retry";

type Store = Pick<Storage, "getItem" | "setItem">;

const KEY = "sr-fixes";
/** A day of fixes every three minutes. */
export const QUEUE_LIMIT = 500;

export function readQueue(store: Store): Fix[] {
  try {
    const value: unknown = JSON.parse(store.getItem(KEY) ?? "[]");
    return Array.isArray(value) ? (value as Fix[]) : [];
  } catch {
    return [];
  }
}

const write = (store: Store, fixes: Fix[]) => store.setItem(KEY, JSON.stringify(fixes));

/** Adds a fix, dropping the oldest when the queue is full. */
export const enqueue = (store: Store, fix: Fix) =>
  write(store, [...readQueue(store), fix].slice(-QUEUE_LIMIT));

/**
 * Sends what is waiting, one trip at a time, so a trip the server refuses cannot hold up another.
 * Fixes added while this runs stay in the queue.
 */
export async function flush(
  store: Store,
  send: (fixes: Fix[]) => Promise<Sent>,
): Promise<{ sent: Fix | null; waiting: number }> {
  const queued = readQueue(store);
  let sent: Fix | null = null;
  for (const tripId of new Set(queued.map((fix) => fix.tripId))) {
    const batch = queued.filter((fix) => fix.tripId === tripId);
    const result = await send(batch).catch((): Sent => "retry");
    if (result === "retry") continue;
    const done = new Set(batch.map((fix) => fix.at));
    write(
      store,
      readQueue(store).filter((fix) => fix.tripId !== tripId || !done.has(fix.at)),
    );
    if (result === "saved") sent = batch[batch.length - 1];
  }
  return { sent, waiting: readQueue(store).length };
}
