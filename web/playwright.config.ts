import { defineConfig, devices } from "@playwright/test";

// SITE_URL points the tests at an already deployed site, and starts no local server
const site = process.env.SITE_URL;

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  // the live tests share demo boats and accounts, so one at a time
  workers: 1,
  use: { baseURL: site ?? "http://localhost:3100" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: site
    ? undefined
    : {
        // CI builds in its own step
        command: `${process.env.CI ? "" : "npm run build && "}npm run start -- --port 3100`,
        url: "http://localhost:3100",
        reuseExistingServer: false,
        timeout: 300_000,
      },
});
