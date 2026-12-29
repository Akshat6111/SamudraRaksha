// The Home Screen app files and the drift API's pass-through. The health check needs the live API.

import { expect, test } from "@playwright/test";

test("the Home Screen app files are served", async ({ page, request }) => {
  const manifest = await (await request.get("/manifest.webmanifest")).json();
  expect(manifest).toMatchObject({ display: "standalone", start_url: "/home" });
  for (const path of [
    ...manifest.icons.map((icon: { src: string }) => icon.src),
    "/serwist/sw.js",
  ]) {
    expect((await request.get(path)).status(), path).toBe(200);
  }
  await page.goto("/signin");
  for (const rel of ["manifest", "apple-touch-icon"]) {
    await expect(page.locator(`link[rel="${rel}"]`)).toHaveCount(1);
  }
});

test("the drift API is reached through our own address, and only its known calls", async ({
  request,
}) => {
  test.setTimeout(150_000);
  // a sleeping free server takes about half a minute
  await expect
    .poll(async () => (await request.get("/drift-api/health")).status(), { timeout: 120_000 })
    .toBe(200);
  for (const path of ["/drift-api/docs", "/drift-api/openapi.json", "/drift-api/drift/a.b"]) {
    expect((await request.get(path)).status(), path).toBe(404);
  }
  // no token: the API itself refuses
  expect((await request.get("/drift-api/drift/no-such-job")).status()).toBe(401);
});
