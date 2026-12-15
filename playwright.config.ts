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
    // The same checks in the other two browser engines. Their fake
    // clocks can be far slower than Chromium's: WebKit on Windows takes
    // about 30 ms of real time for every timer it fires.
    { name: "firefox", testDir: "./tests/checks", timeout: 300_000, use: { ...devices["Desktop Firefox"] } },
    { name: "webkit", testDir: "./tests/checks", timeout: 300_000, use: { ...devices["Desktop Safari"] } },
    // A player for Improbable Mission, built step by step. It needs a
    // local build of the game (see tests/player/support/local-game.ts).
    { name: "player", testDir: "./tests/player", timeout: 600_000, use: { ...devices["Desktop Chrome"] } },
    // Tapestry's own room checks, rebuilt. They need a local build of
    // the game (see tests/rooms/support/local-tapestry.ts).
    { name: "rooms", testDir: "./tests/rooms", timeout: 300_000, use: { ...devices["Desktop Chrome"] } },
    // Demonstrations, some expected to fail, that explain why the
    // checks are built the way they are. Slow; run them on purpose.
    { name: "experiments", testDir: "./tests/experiments", use: { ...devices["Desktop Chrome"] } },
  ],
});
