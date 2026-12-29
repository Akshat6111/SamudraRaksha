// The search team with no signal, on the built site and the live project: a late demo boat, a
// plan sent to a real searcher, then reports made offline and sent once when the signal returns.
// The rows and the photo it makes are removed afterwards.
//
// The site must be built to use a drift API that is running, for example a local one:
//   NEXT_PUBLIC_API_URL=http://localhost:8000 npx playwright test team-offline

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseEnv } from "node:util";

import { type Browser, type BrowserContext, expect, type Page, test } from "@playwright/test";

function password(): string {
  try {
    return parseEnv(readFileSync(resolve("../.env"), "utf8")).DEMO_PASSWORD ?? "";
  } catch {
    return "";
  }
}

// a service worker's own requests must go offline with the page
process.env.PW_EXPERIMENTAL_SERVICE_WORKER_NETWORK_EVENTS = "1";

// nothing from a sign-in is recorded to disk
test.use({ trace: "off", screenshot: "off", video: "off" });
test.skip(!password(), "DEMO_PASSWORD is not in the root .env: offline use was NOT tested");
test.setTimeout(300_000);

const PYTHON = resolve("../api/.venv/Scripts/python");
const SHOTS = process.env.SHOTS_DIR;
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/offline-${name}.png` });
};

let tripId = "";
let regNo = "";

test.beforeAll(() => {
  const out = execFileSync(PYTHON, [resolve("../scripts/make_late_trip.py")]).toString();
  [tripId, regNo] = out.trim().split(" ");
});

test.afterAll(() => {
  if (!tripId) return;
  execFileSync(PYTHON, [resolve("../scripts/remove_test_trips.py"), tripId], { stdio: "inherit" });
});

async function signIn(context: BrowserContext, name: string, home: RegExp): Promise<Page> {
  const page = await context.newPage();
  await page.route("**/auth/v1/token?grant_type=password", (route) =>
    route.continue({ postData: { ...route.request().postDataJSON(), password: password() } }),
  );
  await page.goto("/signin");
  await page.getByRole("button", { name: "Officers and admin" }).click();
  await page.getByLabel("Email").fill(`demo-${name}@example.com`);
  await page.getByLabel("Password").fill("stand-in");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(home, { timeout: 30_000 });
  await page.unrouteAll();
  return page;
}

/** A plan for team A on the new case, made and sent by the control room. */
async function sendPlanFor(browser: Browser) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    reducedMotion: "reduce",
  });
  const room = await signIn(context, "controller", /\/control$/);
  await room
    .getByRole("button", { name: new RegExp(regNo) })
    .first()
    .click();
  await room.getByRole("button", { name: /^Run drift/ }).click();
  await expect(room.locator("[data-cloud]")).toBeAttached({ timeout: 180_000 });
  await room.getByRole("tab", { name: "Search plan" }).click();
  await room.getByRole("checkbox", { name: "Demo Search Team B" }).uncheck();
  await room.getByRole("button", { name: "Plan search" }).click();
  await room.getByRole("button", { name: "Send to teams" }).click({ timeout: 90_000 });
  await expect(room.getByText("With the teams")).toBeVisible({ timeout: 30_000 });
  return room;
}

/** What the phone has saved, read from its own database. */
const onPhone = (page: Page) =>
  page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((done, fail) => {
      const open = indexedDB.open("sr-team");
      open.onsuccess = () => done(open.result);
      open.onerror = () => fail(open.error);
    });
    const all = <T>(store: string) =>
      new Promise<T[]>((done) => {
        const read = db.transaction(store).objectStore(store).getAll();
        read.onsuccess = () => done(read.result as T[]);
      });
    const zones = await all<{ mapBytes?: number }>("kv");
    const reports = await all<{ state: string; body: { kind: string } }>("reports");
    db.close();
    return {
      mapBytes: zones.find((z) => z.mapBytes)?.mapBytes ?? 0,
      reports: reports.map((r) => `${r.body.kind}:${r.state}`).sort(),
    };
  });

test("the team works with no signal and sends once when it returns", async ({ browser }) => {
  const room = await sendPlanFor(browser);
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    permissions: ["geolocation"],
    geolocation: { latitude: 17.2, longitude: 83.9 },
  });
  let page = await signIn(context, "searcher1", /\/team$/);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await expect(page.getByText(`Zone A · ${regNo}`)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/Zone and map saved/)).toBeVisible({ timeout: 90_000 });
  const saved = await onPhone(page);
  console.log(`MAP SAVED FOR THE ZONE: ${(saved.mapBytes / 1e6).toFixed(2)} MB`);
  console.log(
    `ALL SITE STORAGE: ${await page.evaluate(async () =>
      (((await navigator.storage.estimate()).usage ?? 0) / 1e6).toFixed(1),
    )} MB`,
  );
  await shot(page, "1-online");

  // --- no signal from here ---
  await context.setOffline(true);
  await page.close();
  page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  const maps: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/object/public/map/")) maps.push(r.url());
  });
  // proof that the worker cannot reach the server either: a page it has not saved
  await page.goto("/signin");
  await expect(page.getByRole("heading", { name: "No connection" })).toBeVisible();
  // the Home Screen opens /home
  await page.goto("/home");
  await expect(page).toHaveURL(/\/team$/);
  await expect(page.getByText(`Zone A · ${regNo}`)).toBeVisible();
  await expect(page.locator("[data-drawn]")).toBeAttached({ timeout: 30_000 });
  await expect(page.getByText(/No signal\. Zone as last read/)).toBeVisible();
  await page.waitForTimeout(3_000);
  await shot(page, "2-offline");
  expect(maps, "map pieces asked of the network while offline").toEqual([]);

  const png = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 2000;
    canvas.height = 1500;
    const draw = canvas.getContext("2d")!;
    draw.fillStyle = "#175c85";
    draw.fillRect(0, 0, 2000, 1500);
    draw.fillStyle = "#fff";
    draw.fillRect(800, 600, 400, 200);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  await page.getByRole("button", { name: "Start sweep" }).click();
  for (const [latitude, longitude] of [
    [17.2, 83.9],
    [17.2, 83.91],
    [17.2, 83.92],
  ]) {
    await context.setGeolocation({ latitude, longitude });
    await page.waitForTimeout(1_500);
  }
  await page.getByRole("button", { name: "Report sighting" }).click();
  await page.locator('input[type="file"]').setInputFiles({
    name: "seen.png",
    mimeType: "image/png",
    buffer: Buffer.from(png, "base64"),
  });
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await page.getByRole("button", { name: "Finish sweep" }).click();
  await page.getByRole("button", { name: "Yes, send" }).click();
  await expect(page.getByText("4 waiting to send")).toBeVisible();
  await shot(page, "3-waiting");

  // closing and opening again loses nothing
  await page.reload();
  await expect(page.getByText("4 waiting to send")).toBeVisible({ timeout: 30_000 });
  expect((await onPhone(page)).reports).toEqual([
    "nothing:waiting",
    "photo:waiting",
    "sighting:waiting",
    "sweep:waiting",
  ]);

  // --- the signal returns ---
  const posted: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && r.url().includes("/drift-api/search/update")) {
      posted.push(r.postData() ?? "");
    }
  });
  await context.setOffline(false);
  await expect
    .poll(async () => (await onPhone(page)).reports, { timeout: 120_000 })
    .toEqual(["nothing:sent", "photo:sent", "sighting:sent", "sweep:sent"]);
  await expect(page.getByText(/waiting to send/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Report sent" })).toBeDisabled({
    timeout: 30_000,
  });
  expect(posted, "one call for the sighting and one for the searched zone").toHaveLength(2);
  await shot(page, "4-sent");

  // the control room has them, once each
  await room.reload();
  await room
    .getByRole("button", { name: new RegExp(regNo) })
    .first()
    .click();
  await room.getByRole("tab", { name: "Search plan" }).click();
  await expect(room.getByText("Sighting reported · Debris")).toHaveCount(1, { timeout: 60_000 });
  const tab = room.waitForEvent("popup");
  const link = room
    .context()
    .waitForEvent("request", (r) => r.url().includes("/storage/v1/object/sign/sightings/"));
  await room.getByRole("button", { name: "Photo" }).click();
  await Promise.all([tab, link]);
  await room.waitForTimeout(2_000);
  await shot(room, "5-control");

  // signing out takes the zone off the phone
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/signin$/, { timeout: 30_000 });
  expect((await onPhone(page)).mapBytes).toBe(0);
  expect(await page.evaluate(() => caches.has("sr-pages"))).toBe(false);
  expect(errors).toEqual([]);
});
