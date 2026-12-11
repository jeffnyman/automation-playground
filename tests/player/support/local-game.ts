import { test as base, expect, type Page } from "@playwright/test";
import { installHarness } from "./harness.ts";
import { installMission } from "./mission.ts";
import { installPlanner } from "./planner.ts";
import { installSnapshots } from "./snapshots.ts";
import { installTower } from "./tower.ts";

// The player works with a local build of Improbable Mission, served by
// the game's own dev server, because it reads the game's state from its
// source modules. To run it, clone the game and start the server:
//
//   git clone https://github.com/jeffnyman/improbable-mission.git
//   cd improbable-mission
//   npm ci
//   npx vite --port 5399 --strictPort
//
// IMPROBABLE_DEV_URL points somewhere else if need be.

export const DEV_URL = process.env.IMPROBABLE_DEV_URL ?? "http://localhost:5399/improbable-mission/";

declare global {
  interface Window {
    // The harness, and later the player. The game's objects are
    // untyped from out here, so this is too.
    __h: any;
  }
}

export interface GameOptions {
  // The tower layout, from 0 to 10.
  map: number;
  seed: number;
  // The game's cheat codes, such as "stayforever" and "timelord".
  cheats?: string[];
}

// Tests here skip, with directions, when the dev server isn't running.
export const test = base.extend<{}, { devServer: boolean }>({
  devServer: [
    async ({}, use) => {
      const up = await fetch(DEV_URL).then(
        (response) => response.ok,
        () => false,
      );
      await use(up);
    },
    { scope: "worker" },
  ],
  page: async ({ page, devServer }, use) => {
    test.skip(!devServer, `start Improbable Mission's dev server at ${DEV_URL} (see tests/player/support/local-game.ts)`);
    await use(page);
  },
});

export { expect };

// Opens the game with the harness installed, accepts the mission, and
// takes control once the engine has started.
export async function openLocalGame(page: Page, { map, seed, cheats = [] }: GameOptions) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(installHarness, { seed, sourceBase: new URL("src/", DEV_URL).pathname });

  const url = new URL(DEV_URL);
  url.searchParams.set("map", String(map));
  if (cheats.length) url.searchParams.set("cheats", cheats.join(","));
  await page.goto(url.href);

  await page.click("#accept");
  await page.waitForFunction(() => window.__h.stepLoop, null, { timeout: 30_000 });
  await page.evaluate(async () => {
    await window.__h.load();
    window.__h.takeControl();
  });
  await page.evaluate(installSnapshots);
  await page.evaluate(installTower);
  await page.evaluate(installPlanner);
  await page.evaluate(installMission);
}
