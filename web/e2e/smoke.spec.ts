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
