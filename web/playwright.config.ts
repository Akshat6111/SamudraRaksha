import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  // the live tests share demo boats and accounts, so one at a time
  workers: 1,
  use: { baseURL: "http://localhost:3100" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    // CI builds in its own step
    command: `${process.env.CI ? "" : "npm run build && "}npm run start -- --port 3100`,
    url: "http://localhost:3100",
    reuseExistingServer: false,
    timeout: 300_000,
  },
});
