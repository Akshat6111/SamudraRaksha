import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseEnv } from "node:util";

import { type BrowserContext, expect, type Page, test } from "@playwright/test";

import { DEMO_COOKIE, DEMO_ROLES, type DemoRole } from "../lib/auth/demo";
import { HOMES, type Role } from "../lib/auth/roles";

/** One setting from a git-ignored env file, without loading the rest into the environment. */
function setting(file: string, name: string): string {
  try {
    return parseEnv(readFileSync(resolve(file), "utf8"))[name] ?? "";
  } catch {
    return "";
  }
}

// nothing from a sign-in is recorded to disk
test.use({ trace: "off", screenshot: "off", video: "off" });

const PAGES = [...new Set(Object.values(HOMES))];
const BUTTONS: Record<DemoRole, string> = {
  fisher: "Fisherman",
  family: "Family",
  searcher: "Search team",
  controller: "Control room",
  harbour_officer: "Harbour officer",
  admin: "Admin",
};

/** The role stays on its own page and is sent there from every other. */
async function checkEveryPage(page: Page, role: Role) {
  for (const path of PAGES) {
    await page.goto(path);
    await expect(page, `${role} asking for ${path}`).toHaveURL(new RegExp(`${HOMES[role]}$`));
  }
}

async function supabaseTraces(page: Page, context: BrowserContext) {
  const cookies = (await context.cookies()).map((cookie) => cookie.name);
  const stored = await page.evaluate(() => Object.keys(localStorage));
  return [...cookies, ...stored].filter((name) => name.startsWith("sb-"));
}

async function tryAs(page: Page, role: DemoRole) {
  await page.goto("/signin");
  await page.getByText("Demo accounts").click();
  await page.getByRole("button", { name: BUTTONS[role], exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`${HOMES[role]}$`));
}

test.describe("try as a demo role", () => {
  for (const role of DEMO_ROLES) {
    test(`${role} opens its own page only`, async ({ page, context }) => {
      await tryAs(page, role);
      await expect(page.getByText("Demo", { exact: true })).toBeVisible();
      await expect(page.getByRole("button", { name: "Sign out" })).toHaveCount(0);
      expect(await supabaseTraces(page, context)).toEqual([]);
      const pass = (await context.cookies()).find((cookie) => cookie.name === DEMO_COOKIE);
      expect(pass).toMatchObject({ value: role, httpOnly: true, sameSite: "Lax" });
      await checkEveryPage(page, role);
    });
  }

  test("leaving the demo closes the role pages", async ({ page }) => {
    await tryAs(page, "controller");
    await page.getByRole("button", { name: "Leave the demo" }).click();
    await expect(page).toHaveURL(/\/signin$/);
    await page.goto("/control");
    await expect(page).toHaveURL(/\/signin$/);
  });

  test("another role can be picked without leaving first", async ({ page }) => {
    await tryAs(page, "family");
    await tryAs(page, "admin");
  });

  for (const value of ["public", "superuser"]) {
    test(`a made-up pass "${value}" counts as signed out`, async ({ page, context }) => {
      await context.addCookies([{ name: DEMO_COOKIE, value, url: "http://localhost:3100" }]);
      for (const path of PAGES) {
        await page.goto(path);
        await expect(page).toHaveURL(/\/signin$/);
      }
    });
  }
});

// these sign in to the live project's demo accounts, so they need the network and the password
test.describe("real accounts", () => {
  const ACCOUNTS: Record<Role, string> = {
    controller: "controller",
    harbour_officer: "officer",
    fisher: "fisher1",
    family: "family1",
    searcher: "searcher1",
    public: "public",
    admin: "admin",
  };
  const password = setting("../.env", "DEMO_PASSWORD");
  test.skip(!password, "DEMO_PASSWORD is not in the root .env: real accounts were NOT checked");

  for (const [role, name] of Object.entries(ACCOUNTS) as [Role, string][]) {
    test(`${role} signs in, opens its own page only, and signs out`, async ({ page, context }) => {
      // a demo pass left over from before must not outlive a real sign-in
      await context.addCookies([
        { name: DEMO_COOKIE, value: "admin", url: "http://localhost:3100" },
      ]);
      // the page only ever holds a stand-in; the password is added as the request leaves,
      // so it cannot appear in Playwright's logs or page snapshots
      await page.route("**/auth/v1/token?grant_type=password", (route) =>
        route.continue({ postData: { ...route.request().postDataJSON(), password } }),
      );
      await page.goto("/signin");
      await page.getByRole("button", { name: "Officers and admin" }).click();
      await page.getByLabel("Email").fill(`demo-${name}@example.com`);
      await page.getByLabel("Password").fill("stand-in");
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`${HOMES[role]}$`), { timeout: 30_000 });
      await checkEveryPage(page, role);
      expect((await context.cookies()).map((cookie) => cookie.name)).not.toContain(DEMO_COOKIE);
      await page.getByRole("button", { name: "Sign out" }).click();
      await expect(page).toHaveURL(/\/signin$/);
      await page.goto(HOMES[role]);
      await expect(page).toHaveURL(/\/signin$/);
    });
  }
});

test("new users cannot sign up", async ({ request }) => {
  const url = setting(".env.local", "NEXT_PUBLIC_SUPABASE_URL");
  const key = setting(".env.local", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
  test.skip(!url || !key, "Supabase settings are not in web/.env.local: NOT checked");
  const reply = await request.get(`${url}/auth/v1/settings`, { headers: { apikey: key } });
  expect(reply.ok()).toBe(true);
  expect((await reply.json()).disable_signup).toBe(true);
});
