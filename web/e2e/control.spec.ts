// The control room on the live project: a late demo boat, a drift run, a search plan and a team's
// report. The rows it makes are removed afterwards.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseEnv } from "node:util";

import { type Browser, expect, type Page, test } from "@playwright/test";

function password(): string {
  try {
    return parseEnv(readFileSync(resolve("../.env"), "utf8")).DEMO_PASSWORD ?? "";
  } catch {
    return "";
  }
}

// nothing from a sign-in is recorded to disk
test.use({ trace: "off", screenshot: "off", video: "off" });
test.skip(!password(), "DEMO_PASSWORD is not in the root .env: the control room was NOT tested");
test.setTimeout(240_000);

const PYTHON = resolve("../api/.venv/Scripts/python");
// stays in the audit log for good, so it has to explain itself
const TEST_NOTE = "AUTOMATED TEST on a demo boat. Not a real emergency. No action needed.";
const SHOTS = process.env.SHOTS_DIR;
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/control-${name}.png` });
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

async function signIn(browser: Browser, name: string, home: RegExp, width = 1440): Promise<Page> {
  const context = await browser.newContext({
    viewport: { width, height: width > 900 ? 900 : 844 },
    reducedMotion: process.env.FLY === "1" ? "no-preference" : "reduce",
  });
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
  return page;
}

test("a team's report moves the controller's map", async ({ browser }) => {
  const room = await signIn(browser, "controller", /\/control$/);
  const errors: string[] = [];
  room.on("pageerror", (error) => errors.push(error.message));
  await room
    .getByRole("button", { name: new RegExp(regNo) })
    .first()
    .click();
  await expect(room.getByRole("heading", { name: regNo })).toBeVisible();
  await expect(room.getByText(/Overdue for/)).toBeVisible();
  await shot(room, "1-late");

  await room.getByRole("button", { name: /^Run drift/ }).click();
  await expect(room.locator("[data-cloud]")).toBeAttached({ timeout: 150_000 });
  await expect(room.getByText(/Likely area/)).toBeVisible();
  await expect(room.getByRole("slider")).toBeVisible();
  await room.waitForTimeout(3_000); // tiles and the camera
  await shot(room, "2-map");

  await room.getByRole("tab", { name: "Alerts" }).click();
  await expect(room.getByText(/Overdue · /).first()).toBeVisible();
  await room.getByRole("tab", { name: "Log" }).click();
  await expect(room.getByText("Search case opened")).toBeVisible();
  // a plan for team A only, sent to the team
  await room.getByRole("tab", { name: "Search plan" }).click();
  await room.getByRole("checkbox", { name: "Demo Search Team B" }).uncheck();
  await room.getByRole("button", { name: "Plan search" }).click();
  await expect(room.getByText(/chance that any team finds the boat/)).toBeVisible({
    timeout: 90_000,
  });
  await room.getByRole("button", { name: "Send to teams" }).click();
  await expect(room.getByText("With the teams")).toBeVisible({ timeout: 30_000 });
  await room.waitForTimeout(2_000);
  await shot(room, "3-plan");

  const team = await signIn(browser, "searcher1", /\/team$/, 390);
  team.on("pageerror", (error) => errors.push(error.message));
  await expect(team.getByText(`Zone A · ${regNo}`)).toBeVisible({ timeout: 30_000 });
  await team.waitForTimeout(3_000);
  await shot(team, "4-team");

  // the searcher marks the area; how long until the controller's map is different?
  const before = await room.locator("[data-cloud]").getAttribute("data-cloud");
  await team.getByRole("button", { name: "Searched — nothing found" }).click();
  // where the time goes: each API call of both windows, from the click
  let started = Date.now();
  const since = () => `${((Date.now() - started) / 1000).toFixed(2)} s`;
  for (const [who, page] of [
    ["team", team],
    ["room", room],
  ] as const) {
    page.on("request", (r) => {
      const at = r.url().split("/drift-api/")[1];
      if (at) console.log(`  ${who} asks ${at.replace(/[0-9a-f-]{36}/, "…")} at ${since()}`);
    });
    page.on("response", (r) => {
      const at = r.url().split("/drift-api/")[1];
      if (at) console.log(`  ${who} got ${at.replace(/[0-9a-f-]{36}/, "…")} at ${since()}`);
    });
  }
  started = Date.now();
  await team.getByRole("button", { name: "Yes, send" }).click();
  // the zone turns hatched from the database alone, before the new areas are computed
  const hatched = expect(room.locator("span", { hasText: /^Searched, nothing found · / }).first())
    .toBeVisible({ timeout: 60_000 })
    .then(() => console.log(`ZONE SHOWN SEARCHED after ${since()}`));
  await expect(room.locator("[data-cloud]")).not.toHaveAttribute("data-cloud", before!, {
    timeout: 60_000,
  });
  const seconds = (Date.now() - started) / 1000;
  console.log(`CONTROLLER MAP CHANGED after ${seconds.toFixed(2)} s`);
  await hatched;
  await expect(team.getByRole("button", { name: "Report sent" })).toBeVisible({ timeout: 60_000 });
  await expect(room.getByText(/Searched, nothing found · /).first()).toBeVisible({
    timeout: 30_000,
  });
  await room.waitForTimeout(2_000);
  await shot(room, "5-after");

  // these go into the append-only audit log, so only when asked for
  if (process.env.REPORT === "1") {
    const dialog = room.getByRole("dialog");
    await room.getByRole("button", { name: "Withdraw" }).click();
    await dialog.getByLabel("Reason").fill(TEST_NOTE);
    await dialog.getByRole("button", { name: "Withdraw" }).click();
    await expect(room.getByText(/^Not searched yet/)).toBeVisible({ timeout: 60_000 });
    await room.getByRole("button", { name: "Mark searched" }).click();
    await expect(
      room.locator("span", { hasText: /^Searched, nothing found · / }).first(),
    ).toBeVisible({ timeout: 60_000 });

    await room.getByRole("tab", { name: "Case" }).click();
    await room.getByRole("button", { name: "Mark back safe" }).click();
    await dialog.getByRole("button", { name: "Mark back safe" }).click();
    await expect(room.getByRole("button", { name: "Reopen case" })).toBeVisible({
      timeout: 30_000,
    });
    await shot(room, "6-closed");
    await room.getByRole("button", { name: "Reopen case" }).click();
    await dialog.getByRole("button", { name: "Reopen case" }).click();
    await expect(room.getByRole("button", { name: "Mark back safe" })).toBeVisible({
      timeout: 30_000,
    });
    await room.getByRole("tab", { name: "Log" }).click();
    await expect(room.getByText("Case reopened")).toBeVisible();
    await shot(room, "7-log");
  }
  expect(errors).toEqual([]);
});
