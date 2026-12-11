import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  fullyParallel: true,
  // The tests drive the live sites and load every sound and sprite sheet
  // the games use. With more than two browsers at once, media loading
  // slows enough that Gauntlet falls back to its 15 second sound timeout.
  workers: 2,
  timeout: 60_000,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    trace: "retain-on-failure",
    video: "retain-on-failure",
  },
  projects: [
    // What the games should do. These run on every change.
    { name: "checks", testDir: "./tests/checks", use: { ...devices["Desktop Chrome"] } },
    // Demonstrations, some expected to fail, that explain why the
    // checks are built the way they are. Slow; run them on purpose.
    { name: "experiments", testDir: "./tests/experiments", use: { ...devices["Desktop Chrome"] } },
  ],
});
