import { browserClient } from "@/lib/supabase/client";

import { type PushStore, turnOff } from "./push";

const table = () => browserClient().from("push_subscriptions");

export const pushStore: PushStore = {
  async has(endpoint) {
    const { data, error } = await table().select("id").eq("endpoint", endpoint).maybeSingle();
    if (error) throw new Error(error.message);
    return data !== null;
  },
  async save({ endpoint, keys }) {
    const { error } = await table().insert({ endpoint, p256dh: keys?.p256dh, auth: keys?.auth });
    if (!error) return "saved";
    // unique_violation: the address is already stored
    return error.code === "23505" ? "taken" : "failed";
  },
  async remove(endpoint) {
    const { error } = await table().delete().eq("endpoint", endpoint);
    return !error;
  },
};

/** For signing out, while still signed in. It never holds the sign-out up for long. */
export async function forgetThisPhone(): Promise<void> {
  const forget = async () => {
    const registration = await navigator.serviceWorker?.getRegistration();
    if (registration?.pushManager) await turnOff(registration.pushManager, pushStore);
  };
  const giveUp = new Promise<void>((done) => setTimeout(done, 3000));
  await Promise.race([forget().catch(() => {}), giveUp]);
}
