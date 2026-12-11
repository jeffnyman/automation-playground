import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { GAMES } from "../support/games.ts";

// The game draws only to a canvas, but it does publish one piece of
// state to the DOM: the current room's color, as the --game-text
// custom property on <body>. It also has a built-in playback mode,
// ?replay=<url>, which marks <body data-playback="done"> at the end.
//
// Game 1 uses no randomness, so the same input always plays out the
// same way, and nothing needs seeding. Playback runs on the display's
// clock, though, which would make this run take about a minute. The
// test fakes the clock and fast-forwards it instead.

const RECORDING_URL = `${GAMES.adventure}recordings/game1-win.json`;
const recording = readFileSync(new URL("../fixtures/adventure-game1-win.json", import.meta.url), "utf8");

declare global {
  interface Window {
    roomColors: string[];
  }
}

test("a recorded run wins Game 1", async ({ page }) => {
  // Serve the recording as though it were on the game's own site.
  await page.route(RECORDING_URL, (route) =>
    route.fulfill({ contentType: "application/json", body: recording }),
  );

  // Log every change of room color, from the first frame onward.
  await page.addInitScript(() => {
    window.roomColors = [];
    new MutationObserver(() => {
      const color = document.body?.style.getPropertyValue("--game-text");
      if (color && window.roomColors.at(-1) !== color) window.roomColors.push(color);
    }).observe(document, { attributes: true, subtree: true, attributeFilter: ["style"] });
  });

  await page.clock.install();
  await page.goto(`${GAMES.adventure}?replay=${encodeURIComponent(RECORDING_URL)}`);
  await expect(page.locator("body")).toHaveAttribute("data-playback", "playing");

  await page.clock.runFor(60_000);
  await expect(page.locator("body")).toHaveAttribute("data-playback", "done");

  // Walking the route changes the color once per room, about twenty
  // times. Winning flashes the room through a new color every frame
  // for about four seconds, which is what pushes the count far past that.
  const changes = await page.evaluate(() => window.roomColors.length);
  expect(changes).toBeGreaterThan(100);
});
