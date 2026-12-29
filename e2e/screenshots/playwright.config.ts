import { devices } from "@playwright/test";
import tests from "../playwright.config.ts";

/** Takes the README's screenshots (`npm run screenshots`, after `npm run up`). Not a test, so CI doesn't run it. */
export default {
  ...tests,
  testDir: ".",
  globalSetup: "../support/wait-for-norn.ts",
  projects: [{
    name: "screenshots",
    use: { ...devices["Desktop Chrome"], viewport: { width: 1360, height: 850 }, deviceScaleFactor: 2 },
  }],
};
