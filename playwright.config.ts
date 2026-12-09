import { defineConfig, devices } from "@playwright/test";

/**
 * Test suite runs against the live production deployment so every run
 * validates exactly what users see (Supabase, Vercel headers, schedule).
 *
 * Serial execution keeps signup/IP-window-sensitive tests deterministic.
 */
export default defineConfig({
  testDir: "./tests",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  // Prod E2E: 11-route sweeps + cold-start RSC renders regularly exceed 60s.
  timeout: 120_000,
  expect: { timeout: 15_000 },
  reporter: [["list"]],
  use: {
    baseURL: process.env.TEST_BASE_URL || "https://my-linkedin-studio.vercel.app",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    actionTimeout: 30_000,
    navigationTimeout: 45_000,
  },
  projects: [
    {
      name: "chromium-desktop",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
    },
  ],
});
