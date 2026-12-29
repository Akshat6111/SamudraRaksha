// What a phone downloads of the app itself on a first visit, counted on the wire by a small proxy
// in front of the built site. Map tiles and data come from Supabase and are not counted.
//
// Needs the live project's demo accounts and, for the team, a drift API on the laptop:
//   MEASURE=1 NEXT_PUBLIC_API_URL=http://localhost:8000 npx playwright test download-size

import { createServer, request, type Server } from "node:http";
import { brotliDecompressSync, gunzipSync } from "node:zlib";

import { type Browser, type BrowserContext, expect, type Page, test } from "@playwright/test";

import { makeLateTrip, password, removeTrips, sendPlanFor, signIn } from "./live";

process.env.PW_EXPERIMENTAL_SERVICE_WORKER_NETWORK_EVENTS = "1";

test.use({ trace: "off", screenshot: "off", video: "off" });
test.skip(!process.env.MEASURE, "a measurement, run with MEASURE=1");
test.skip(!password(), "DEMO_PASSWORD is not in the root .env");
test.setTimeout(300_000);

const PORT = 3101;
const BASE = `http://localhost:${PORT}`;

type Hit = { path: string; wire: number; raw: number };
let hits: Hit[] = [];
let proxy: Server;

const unpack = (body: Buffer, encoding?: string) =>
  encoding === "gzip" ? gunzipSync(body) : encoding === "br" ? brotliDecompressSync(body) : body;

test.beforeAll(async () => {
  proxy = createServer((incoming, outgoing) => {
    const onward = request(
      { port: 3100, path: incoming.url, method: incoming.method, headers: incoming.headers },
      (reply) => {
        const parts: Buffer[] = [];
        reply.on("data", (part: Buffer) => parts.push(part));
        reply.on("end", () => {
          const body = Buffer.concat(parts);
          hits.push({
            path: incoming.url ?? "",
            wire: body.length,
            raw: unpack(body, reply.headers["content-encoding"]).length,
          });
          outgoing.writeHead(reply.statusCode ?? 502, reply.headers);
          outgoing.end(body);
        });
      },
    );
    onward.on("error", () => outgoing.destroy());
    incoming.pipe(onward);
  });
  await new Promise<void>((done) => proxy.listen(PORT, done));
});

test.afterAll(() => {
  proxy?.close();
});

/** Waits until the site has been asked for nothing for a few seconds. */
async function quiet(page: Page, ms = 4_000) {
  let seen = -1;
  while (seen !== hits.length) {
    seen = hits.length;
    await page.waitForTimeout(ms);
  }
}

const sum = (list: Hit[]) => ({
  files: list.length,
  wire: list.reduce((n, hit) => n + hit.wire, 0),
  raw: list.reduce((n, hit) => n + hit.raw, 0),
});

const line = (what: string, { files, wire, raw }: ReturnType<typeof sum>) =>
  console.log(
    `${what}: ${files} files, ${(wire / 1e6).toFixed(2)} MB sent, ${(raw / 1e6).toFixed(2)} MB unpacked`,
  );

type State = Awaited<ReturnType<BrowserContext["storageState"]>>;

async function session(browser: Browser, name: string, home: RegExp): Promise<State> {
  const context = await browser.newContext();
  await signIn(context, name, home);
  const state = await context.storageState();
  await context.close();
  return state;
}

/** A phone with an empty cache, signed in. `worker: false` leaves out the service worker. */
async function visit(browser: Browser, state: State, path: string, worker: boolean) {
  const context = await browser.newContext({
    baseURL: BASE,
    storageState: state,
    serviceWorkers: worker ? "allow" : "block",
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    permissions: ["geolocation"],
    geolocation: { latitude: 17.2, longitude: 83.9 },
  });
  const page = await context.newPage();
  hits = [];
  await page.goto(path);
  await page.waitForLoadState("networkidle");
  await quiet(page);
  return { context, page };
}

async function measure(browser: Browser, state: State, who: string, path: string) {
  const bare = await visit(browser, state, path, false);
  line(`${who} page without the service worker`, sum(hits));
  await bare.context.close();

  const { context, page } = await visit(browser, state, path, true);
  line(`${who} first visit, everything`, sum(hits));
  const start = page.getByRole("button", { name: "Start trip" });
  if (await start.isVisible()) {
    hits = [];
    await start.click();
    await expect(page.locator("[data-drawn]")).toBeAttached({ timeout: 60_000 });
    await quiet(page);
    line(`${who} more when the map opens`, sum(hits));
  }
  await context.close();
}

test("fisher", async ({ browser }) => {
  await measure(browser, await session(browser, "fisher1", /\/phone$/), "FISHER", "/phone");
});

test("family", async ({ browser }) => {
  await measure(browser, await session(browser, "family1", /\/phone$/), "FAMILY", "/phone");
});

test("team, with a zone to save", async ({ browser }) => {
  const trip = makeLateTrip();
  try {
    const room = await sendPlanFor(browser, trip.regNo);
    await room.context().close();
    await measure(browser, await session(browser, "searcher1", /\/team$/), "TEAM", "/team");
  } finally {
    removeTrips(trip.tripId);
  }
});
