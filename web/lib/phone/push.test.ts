import { describe, expect, it, vi } from "vitest";

import { isOn, keyBytes, type PushStore, type Saved, turnOff, turnOn } from "./push";

function phone(subscribed: string | null = null) {
  let endpoint = subscribed;
  let made = 0;
  const subscription = (of: string) =>
    ({
      endpoint: of,
      toJSON: () => ({ endpoint: of }),
      unsubscribe: async () => {
        endpoint = null;
        return true;
      },
    }) as unknown as PushSubscription;
  return {
    getSubscription: async () => (endpoint ? subscription(endpoint) : null),
    subscribe: vi.fn(async () => subscription((endpoint = `new-${++made}`))),
  };
}

function database(mine: string[] = [], others: string[] = []) {
  const rows = new Set(mine);
  return {
    rows,
    has: async (endpoint) => rows.has(endpoint),
    save: async ({ endpoint }): Promise<Saved> => {
      if (others.includes(endpoint!)) return "taken";
      rows.add(endpoint!);
      return "saved";
    },
    remove: async (endpoint) => rows.delete(endpoint),
  } satisfies PushStore & { rows: Set<string> };
}

const KEY = "BAEC";

describe("alerts on this phone", () => {
  it("decodes the URL-safe key", () => {
    expect([...keyBytes("-_8")]).toEqual([251, 255]);
  });

  it("subscribes and saves", async () => {
    const [manager, store] = [phone(), database()];
    expect(await isOn(manager, store)).toBe(false);
    expect(await turnOn(manager, store, KEY)).toBe(true);
    expect([...store.rows]).toEqual(["new-1"]);
    expect(await isOn(manager, store)).toBe(true);
  });

  it("takes a new address when the old one is saved as someone else's", async () => {
    const [manager, store] = [phone("old"), database([], ["old"])];
    expect(await isOn(manager, store)).toBe(false);
    expect(await turnOn(manager, store, KEY)).toBe(true);
    expect([...store.rows]).toEqual(["new-1"]);
  });

  it("says so when it cannot be saved", async () => {
    const store: PushStore = { ...database(), save: async () => "failed" };
    expect(await turnOn(phone(), store, KEY)).toBe(false);
  });

  it("removes the row and the subscription", async () => {
    const [manager, store] = [phone("old"), database(["old"])];
    expect(await turnOff(manager, store)).toBe(true);
    expect(store.rows.size).toBe(0);
    expect(await manager.getSubscription()).toBeNull();
  });
});
