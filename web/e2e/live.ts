// Helpers for the browser tests that use the live project's demo accounts.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseEnv } from "node:util";

import { type Browser, type BrowserContext, expect, type Page } from "@playwright/test";

export function password(): string {
  try {
    return parseEnv(readFileSync(resolve("../.env"), "utf8")).DEMO_PASSWORD ?? "";
  } catch {
    return "";
  }
}

const PYTHON = resolve("../api/.venv/Scripts/python");

/** A late demo boat; remove it afterwards with `removeTrips`. */
export function makeLateTrip(): { tripId: string; regNo: string } {
  const out = execFileSync(PYTHON, [resolve("../scripts/make_late_trip.py")]).toString();
  const [tripId, regNo] = out.trim().split(" ");
  return { tripId, regNo };
}

export function removeTrips(...ids: string[]) {
  if (!ids.length) return;
  execFileSync(PYTHON, [resolve("../scripts/remove_test_trips.py"), ...ids], { stdio: "inherit" });
}

export async function signIn(context: BrowserContext, name: string, home: RegExp): Promise<Page> {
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
export async function sendPlanFor(browser: Browser, regNo: string): Promise<Page> {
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
