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

test("a controller runs the drift for a late boat", async ({ browser }) => {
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
  await room.getByRole("tab", { name: "Case" }).click();
  expect(errors).toEqual([]);
});
