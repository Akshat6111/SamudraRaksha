import { describe, expect, it } from "vitest";

import { enqueue, type Fix, flush, QUEUE_LIMIT, readQueue } from "./queue";

function store() {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
  };
}

const fix = (tripId: string, minute: number): Fix => ({
  tripId,
  at: new Date(Date.UTC(2027, 0, 1, 0, minute)).toISOString(),
  position: [83.3, 17.7],
});

describe("the unsent fix queue", () => {
  it("keeps fixes while there is no signal and sends them all later", async () => {
    const phone = store();
    enqueue(phone, fix("a", 0));
    enqueue(phone, fix("a", 3));
    expect(await flush(phone, async () => "retry")).toEqual({ sent: null, waiting: 2 });
    const got: Fix[] = [];
    const result = await flush(phone, async (batch) => (got.push(...batch), "saved"));
    expect(got).toHaveLength(2);
    expect(result).toEqual({ sent: fix("a", 3), waiting: 0 });
  });

  it("treats a thrown error like no signal", async () => {
    const phone = store();
    enqueue(phone, fix("a", 0));
    const result = await flush(phone, () => Promise.reject(new Error("offline")));
    expect(result.waiting).toBe(1);
  });

  it("drops a refused trip's fixes without holding up another trip", async () => {
    const phone = store();
    enqueue(phone, fix("ended", 0));
    enqueue(phone, fix("open", 3));
    const result = await flush(phone, async ([first]) =>
      first.tripId === "ended" ? "refused" : "saved",
    );
    expect(result).toEqual({ sent: fix("open", 3), waiting: 0 });
  });

  it("keeps a fix that arrives while the others are being sent", async () => {
    const phone = store();
    enqueue(phone, fix("a", 0));
    await flush(phone, async () => (enqueue(phone, fix("a", 3)), "saved"));
    expect(readQueue(phone)).toEqual([fix("a", 3)]);
  });

  it("drops the oldest when full, and survives a damaged value", () => {
    const phone = store();
    for (let minute = 0; minute <= QUEUE_LIMIT; minute++) enqueue(phone, fix("a", minute));
    expect(readQueue(phone)).toHaveLength(QUEUE_LIMIT);
    expect(readQueue(phone)[0]).toEqual(fix("a", 1));
    phone.setItem("sr-fixes", "{not json");
    expect(readQueue(phone)).toEqual([]);
  });
});
