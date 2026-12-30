// Send the alerts that are due as Web Push. Called by the database (private.request_push).
// Secrets: PUSH_TOKEN, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (scripts/push_setup.py).
import { createClient } from "npm:@supabase/supabase-js@2.121.0";
import {
  ApplicationServer,
  importVapidKeys,
  PushMessageError,
  Urgency,
} from "jsr:@negrel/webpush@0.5.0";

interface Alert {
  id: string;
  user_id: string;
  case_id: string;
  kind: string;
  payload: {
    boat?: string;
    reg_no?: string;
    expected_return_at?: string;
    at?: string; // of a new_fix
    drifting?: boolean;
    has_map?: boolean;
    reason?: string; // of a concern; the family's own note is never sent
  };
}

interface Subscription {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

function env(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

function secretKey(): string {
  const keys = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (!keys) return env("SUPABASE_SERVICE_ROLE_KEY");
  // "server" replaces "default", which leaked and is deleted
  const all = JSON.parse(keys);
  return all.server ?? all.default;
}

async function sameToken(given: string, wanted: string): Promise<boolean> {
  // compare digests, so the time taken does not show how much of a guess was right
  const [a, b] = await Promise.all(
    [given, wanted].map(async (text) =>
      new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)))
    ),
  );
  return a.reduce((diff, byte, i) => diff | (byte ^ b[i]), 0) === 0;
}

function fromBase64Url(text: string): Uint8Array {
  const plain = atob(text.replaceAll("-", "+").replaceAll("_", "/"));
  return Uint8Array.from(plain, (char) => char.charCodeAt(0));
}

function toBase64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

async function applicationServer(): Promise<ApplicationServer> {
  const point = fromBase64Url(env("VAPID_PUBLIC_KEY")); // 0x04, then x and y
  const publicKey = {
    kty: "EC",
    crv: "P-256",
    x: toBase64Url(point.slice(1, 33)),
    y: toBase64Url(point.slice(33)),
  };
  const vapidKeys = await importVapidKeys({
    publicKey,
    privateKey: { ...publicKey, d: env("VAPID_PRIVATE_KEY") },
  });
  return ApplicationServer.new({ contactInformation: env("VAPID_SUBJECT"), vapidKeys });
}

function inIndia(time?: string): string {
  if (!time) return "an earlier time";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(time));
}

const REASONS: Record<string, string> = {
  called_for_help: "A call for help",
  bad_weather: "Bad weather",
  no_contact: "No contact for a long time",
  other: "Other: see the case log",
};

function message(alert: Alert): string {
  const { boat, reg_no, expected_return_at } = alert.payload;
  const name = `${boat || "Boat"} (${reg_no ?? "no number"})`;
  const { at, drifting, has_map } = alert.payload;
  const reason = REASONS[alert.payload.reason ?? ""] ?? "Problem reported";
  const open = "The case stays open until the control room closes it.";
  const news: Record<string, [string, string]> = {
    concern: [
      `Family concern: ${name}`,
      `${reason}. Due back ${inIndia(expected_return_at)} IST.`,
    ],
    returned: [`Back: ${name}`, `Marked returned. ${open}`],
    cancelled: [`Cancelled: ${name}`, `Trip cancelled. ${open}`],
    new_fix: [
      `New position: ${name}`,
      `${drifting ? "Drifting" : "Under power"} at ${inIndia(at)} IST. ` +
      (has_map ? "The drift map is out of date: run it again." : "The case now starts there."),
    ],
  };
  const [title, body] = news[alert.kind] ??
    [`Overdue: ${name}`, `Due back ${inIndia(expected_return_at)} IST and not marked returned.`];
  return JSON.stringify({ title, body, case_id: alert.case_id, kind: alert.kind });
}

Deno.serve(async (request) => {
  if (!(await sameToken(request.headers.get("x-push-token") ?? "", env("PUSH_TOKEN")))) {
    return new Response("not allowed", { status: 401 });
  }
  const db = createClient(env("SUPABASE_URL"), secretKey(), {
    auth: { persistSession: false },
  });
  const server = await applicationServer();
  const claimed = await db.rpc("claim_alerts");
  if (claimed.error) throw new Error(claimed.error.message);
  const alerts = claimed.data as Alert[];
  const counts = { alerts: alerts.length, sent: 0, failed: 0, removed: 0 };

  for (const alert of alerts) {
    const found = await db
      .from("push_subscriptions")
      .select("id, endpoint, p256dh, auth")
      .eq("user_id", alert.user_id);
    if (found.error) throw new Error(found.error.message);
    let delivered = false;
    await Promise.all((found.data as Subscription[]).map(async (device) => {
      try {
        await server
          .subscribe({
            endpoint: device.endpoint,
            keys: { p256dh: device.p256dh, auth: device.auth },
          })
          .pushTextMessage(message(alert), { urgency: Urgency.High, ttl: 86400 });
        delivered = true;
      } catch (error) {
        const status = error instanceof PushMessageError ? error.response.status : 0;
        if (status === 404 || status === 410) {
          await db.from("push_subscriptions").delete().eq("id", device.id);
          counts.removed++;
        } else {
          // the endpoint is a capability to send to this device, so it is not logged
          console.error(`push failed for alert ${alert.id}: ${status || error}`);
          counts.failed++;
        }
      }
    }));
    if (delivered) {
      const saved = await db
        .from("alerts")
        .update({ sent_at: new Date().toISOString() })
        .eq("id", alert.id);
      if (saved.error) throw new Error(saved.error.message);
      counts.sent++;
    }
  }
  return Response.json(counts);
});
