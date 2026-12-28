/** Turning this phone's alerts on and off. The browser and the database are passed in. */

export type Saved = "saved" | "taken" | "failed";

/** The signed-in person's subscriptions; row-level security hides everyone else's. */
export type PushStore = {
  has: (endpoint: string) => Promise<boolean>;
  save: (subscription: PushSubscriptionJSON) => Promise<Saved>;
  remove: (endpoint: string) => Promise<boolean>;
};

type Manager = Pick<PushManager, "getSubscription" | "subscribe">;

export function keyBytes(base64Url: string): Uint8Array<ArrayBuffer> {
  const plain = atob(base64Url.replaceAll("-", "+").replaceAll("_", "/"));
  return Uint8Array.from(plain, (char) => char.charCodeAt(0));
}

/** True only if the browser is subscribed and that subscription is saved as this person's. */
export async function isOn(manager: Manager, store: PushStore): Promise<boolean> {
  const current = await manager.getSubscription();
  return current !== null && store.has(current.endpoint);
}

export async function turnOn(manager: Manager, store: PushStore, key: string): Promise<boolean> {
  const subscribe = () =>
    manager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) });
  let current = (await manager.getSubscription()) ?? (await subscribe());
  if (await store.has(current.endpoint)) return true;
  let saved = await store.save(current.toJSON());
  if (saved === "taken") {
    // left behind by someone who did not sign out: take a new address, and the old row is
    // removed when the push service next answers that it is gone
    await current.unsubscribe();
    current = await subscribe();
    saved = await store.save(current.toJSON());
  }
  return saved === "saved";
}

export async function turnOff(manager: Manager, store: PushStore): Promise<boolean> {
  const current = await manager.getSubscription();
  if (!current) return true;
  const removed = await store.remove(current.endpoint);
  // even if the row stays, an unsubscribed address receives nothing
  const gone = await current.unsubscribe();
  return removed || gone;
}
