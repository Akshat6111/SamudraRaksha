// The real flow on the live project's demo accounts: a fisher starts a trip, the family sees it,
// the fisher comes back. The rows it makes are removed afterwards.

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
test.skip(!password(), "DEMO_PASSWORD is not in the root .env: the real flow was NOT tested");
// a report cannot be taken out of the append-only audit log, so it is sent only when asked for
const REPORT = process.env.REPORT === "1";

const made: string[] = [];
// stays in the audit log for good, so it has to explain itself
const TEST_NOTE = "AUTOMATED TEST on a demo boat. Not a real emergency. No action needed.";
const SHOTS = process.env.SHOTS_DIR;
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/real-${name}.png` });
};
test.afterAll(() => {
  if (!made.length) return;
  execFileSync(
    resolve("../api/.venv/Scripts/python"),
    [resolve("../scripts/remove_test_trips.py"), ...made],
    { stdio: "inherit" },
  );
});

/** A phone signed in as a demo account, standing just off Visakhapatnam. */
async function phone(browser: Browser, name: string): Promise<Page> {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    permissions: ["geolocation"],
    geolocation: { latitude: 17.68, longitude: 83.4 },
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
  await expect(page).toHaveURL(/\/phone$/, { timeout: 30_000 });
  return page;
}

/**
 * A test browser has no push service, so only the browser's half is stood in for: the switch, the
 * service worker and the saving under row-level security are real.
 */
async function fakePush(page: Page) {
  await page.addInitScript(() => {
    const endpoint = `https://web.push.apple.com/e2e-not-a-real-device-${Math.random().toString(36).slice(2)}`;
    let on = false;
    const subscription = {
      endpoint,
      toJSON: () => ({ endpoint, keys: { p256dh: "test", auth: "test" } }),
      unsubscribe: async () => !(on = false),
    };
    PushManager.prototype.getSubscription = async () =>
      (on ? subscription : null) as unknown as PushSubscription;
    PushManager.prototype.subscribe = async () => {
      on = true;
      return subscription as unknown as PushSubscription;
    };
    Object.defineProperty(Notification, "permission", { get: () => "default" });
    Notification.requestPermission = async () => "granted";
  });
}

test("alerts are saved for this phone, and signing out removes them", async ({ browser }) => {
  const family = await phone(browser, "family1");
  await fakePush(family);
  await family.reload();
  const alerts = family.getByRole("switch", { name: /Alerts on this phone/ });
  const stored = (method: string) =>
    family.waitForResponse(
      (r) => r.url().includes("/rest/v1/push_subscriptions") && r.request().method() === method,
    );
  await expect(alerts).toHaveAttribute("aria-checked", "false", { timeout: 30_000 });

  for (const [method, checked] of [
    ["POST", "true"],
    ["DELETE", "false"],
    ["POST", "true"],
  ]) {
    const reply = stored(method);
    await alerts.click();
    expect((await reply).status()).toBeLessThan(300);
    await expect(alerts).toHaveAttribute("aria-checked", checked);
  }
  await shot(family, "4-family-alerts");
  const removed = stored("DELETE");
  await family.getByRole("button", { name: "Sign out" }).click();
  expect((await removed).status()).toBeLessThan(300);
  await expect(family).toHaveURL(/\/signin$/);
});

test("a trip from start to back safe, as the fisher and the family see it", async ({ browser }) => {
  test.setTimeout(150_000);
  const fisher = await phone(browser, "fisher1");
  await expect(fisher.getByRole("link", { name: "INCOIS" })).toBeVisible({ timeout: 30_000 });
  await shot(fisher, "1-fisher-home");
  await fisher.getByRole("button", { name: "Start trip" }).click();
  const inserted = fisher.waitForResponse(
    (r) => r.url().includes("/rest/v1/trips") && r.request().method() === "POST",
  );
  const fixSaved = fisher.waitForResponse((r) => r.url().includes("/rest/v1/trip_fixes"), {
    timeout: 60_000,
  });
  await fisher.getByRole("button", { name: "Confirm trip" }).click();
  const reply = await inserted;
  expect(reply.status()).toBe(201);
  made.push((await reply.json()).id);
  expect((await fixSaved).status()).toBeLessThan(300);
  await expect(fisher.getByText(/Location sent/)).toBeVisible();
  // time for the map tiles, for the picture
  if (SHOTS) await fisher.waitForTimeout(4_000);
  await shot(fisher, "2-fisher-at-sea");
  // a reload reads the trip and its position back from the database
  await fisher.reload();
  await expect(fisher.getByRole("heading", { name: /At sea/ })).toBeVisible({ timeout: 30_000 });

  const family = await phone(browser, "family1");
  await expect(family.getByRole("heading", { name: "At sea" })).toBeVisible({ timeout: 30_000 });
  await expect(family.getByRole("listitem").first()).toContainText("Left the harbour");
  await expect(family.getByText("Last position received")).toBeVisible();
  await expect(family.getByRole("link", { name: "Call Coast Guard 1554" })).toHaveAttribute(
    "href",
    "tel:1554",
  );

  await shot(family, "3-family-at-sea");

  if (REPORT) {
    await family.getByRole("button", { name: "Report a problem" }).click();
    await family.getByRole("dialog").getByLabel("Other").check();
    await family.getByRole("dialog").getByRole("textbox").fill(TEST_NOTE);
    await family.getByRole("button", { name: "Send report" }).click();
    await expect(family.getByText(/^Problem reported · /)).toBeVisible({ timeout: 30_000 });
    await expect(family.getByText("Search case opened")).toBeVisible();
    // the push function has to read the alerts before the clean-up removes them
    await family.waitForTimeout(15_000);
  }

  await fisher.getByRole("button", { name: "I’m back safe" }).click();
  await fisher.getByRole("dialog").getByRole("button", { name: "I’m back safe" }).click();
  await expect(fisher.getByRole("heading", { name: /Welcome back/ })).toBeVisible({
    timeout: 30_000,
  });
  await family.reload();
  await expect(family.getByRole("heading", { name: "Back safe" })).toBeVisible({ timeout: 30_000 });
  if (REPORT) await family.waitForTimeout(15_000);
});
