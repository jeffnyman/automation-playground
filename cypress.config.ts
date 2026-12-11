import { defineConfig } from "cypress";

export default defineConfig({
  // The recordings are shared with the Playwright tests.
  fixturesFolder: "tests/fixtures",
  screenshotsFolder: "cypress/screenshots",
  video: false,
  viewportWidth: 1280,
  viewportHeight: 800,
  // The games load every sound and sprite sheet over the network, and
  // Gauntlet waits up to 15 seconds for its sounds on a slow day.
  pageLoadTimeout: 60_000,
  defaultCommandTimeout: 20_000,
  e2e: {
    specPattern: "cypress/e2e/**/*.cy.ts",
    supportFile: false,
    setupNodeEvents(on) {
      // Ask for reduced motion, which makes Improbable Mission skip its
      // opening crawl. Playwright sets this per test; Cypress sets it
      // when it starts the browser.
      on("before:browser:launch", (browser, launchOptions) => {
        if (browser.family === "chromium") launchOptions.args.push("--force-prefers-reduced-motion");
        return launchOptions;
      });
    },
  },
});
