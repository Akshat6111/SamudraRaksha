import { expect, test } from "@playwright/test";

test("the landing page loads with both ways in", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Find the");
  await expect(page.getByRole("link", { name: "Try the live demo" }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "INCOIS" }).first()).toBeVisible();
});

test("the sign-in page loads", async ({ page }) => {
  await page.goto("/signin");
  await expect(page.getByRole("button", { name: "Send code" })).toBeVisible();
});

// needs the map tiles in Supabase Storage, so it needs the network
test("the demo control room draws the map without signing in", async ({ page }) => {
  test.skip(process.env.NO_MAP_TILES === "1", "no project address: the map was NOT tested");
  const calls: string[] = [];
  page.on("request", (request) => calls.push(request.url()));
  await page.goto("/demo");
  await expect(page.getByText("Demo", { exact: true })).toBeVisible();
  await expect(page.locator("[data-drawn]")).toBeVisible({ timeout: 45_000 });
  // the map credit folds to a button, and must be there to open
  await page.getByLabel("Toggle attribution").click();
  await expect(page.getByRole("link", { name: "OpenStreetMap" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "DEMO-007" })).toBeVisible();
  // public map files are the only thing it may ask another server for
  const elsewhere = calls.filter(
    (url) => /supabase\.co|onrender\.com/.test(url) && !url.includes("/object/public/map/"),
  );
  expect(elsewhere).toEqual([]);
});

for (const path of ["/phone", "/team", "/harbour", "/control", "/admin"]) {
  test(`a signed-out visit to ${path} goes to sign-in`, async ({ page }) => {
    await page.goto(path);
    await expect(page).toHaveURL(/\/signin$/);
  });
}

test("an unknown address shows the 404 page", async ({ page }) => {
  const response = await page.goto("/no-such-page");
  expect(response?.status()).toBe(404);
  await expect(
    page.getByRole("heading", { name: "This page drifted off the chart." }),
  ).toBeVisible();
});

for (const path of ["/", "/demo", "/signin"]) {
  test(`${path} is sent with the security headers`, async ({ request }) => {
    const headers = (await request.get(path)).headers();
    expect(headers["content-security-policy"]).toBe("frame-ancestors 'none'");
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
    expect(headers["permissions-policy"]).toContain("geolocation=(self)");
  });
}

test("the service worker may control the whole site", async ({ request }) => {
  const reply = await request.get("/serwist/sw.js");
  expect(reply.status()).toBe(200);
  expect(reply.headers()["content-type"]).toContain("javascript");
  expect(reply.headers()["service-worker-allowed"]).toBe("/");
});

test("the app can be added to a home screen", async ({ request }) => {
  const manifest = await (await request.get("/manifest.webmanifest")).json();
  expect(manifest).toMatchObject({ display: "standalone", start_url: "/home" });
});

test("the drift proxy refuses a path it does not know", async ({ request }) => {
  expect((await request.get("/drift-api/anything-else")).status()).toBe(404);
});

// only a deployed site has a real API behind it
test("the drift proxy reaches the API", async ({ request }) => {
  test.skip(!process.env.SITE_URL, "no SITE_URL: the real drift API was NOT tested");
  test.setTimeout(150_000);
  // a sleeping server answers 502 until it has started
  await expect(async () => {
    expect((await request.get("/drift-api/live")).status()).toBe(200);
  }).toPass({ timeout: 120_000 });
});

test("the design check pages are not public", async ({ request }) => {
  expect((await request.get("/styleguide")).status()).toBe(404);
});
