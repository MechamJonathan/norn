import { defineConfig, devices } from "@playwright/test";

/**
 * Browser tests (QR-TEST-04, 05; design §12). They run against the production images behind Caddy, which
 * `npm run up` starts on https://localhost:8443.
 */
export default defineConfig({
  testDir: "tests",
  globalSetup: "./support/wait-for-norn.ts",
  fullyParallel: true,             // every test signs up its own member, so they can't see each other's data
  forbidOnly: !!process.env.CI,
  retries: 0,                      // a retry hides a flaky test instead of fixing it (QR-TEST-07)
  reporter: process.env.CI ? [["list"], ["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: process.env.NORN_URL ?? "https://localhost:8443",
    ignoreHTTPSErrors: true,       // on localhost, Caddy signs its own certificate
    locale: "en-US",
    timezoneId: "UTC",
    contextOptions: { reducedMotion: "reduce" },   // no waiting for decoration
    trace: "retain-on-failure",
  },
  projects: [
    { name: "chromium", testIgnore: "phone.spec.ts", use: { ...devices["Desktop Chrome"] } },
    { name: "webkit", testIgnore: "phone.spec.ts", use: { ...devices["Desktop Safari"] } },
    { name: "phone", testMatch: "phone.spec.ts", use: { ...devices["iPhone 15"] } },
  ],
});
