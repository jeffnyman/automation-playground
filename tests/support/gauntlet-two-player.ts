import type { Page } from "@playwright/test";
import { openSteppedLevel } from "./gauntlet.ts";

// The second player is always the valkyrie. It is either the game's
// buddy, playing as one of its personas, or the buddy with its brain
// taken out, so that the test's random input drives it instead.
export const SECOND_PLAYERS = [
  "random",
  "guardian",
  "foodhog",
  "wanderer",
  "gloryhog",
  "rusher",
  "freeloader",
  "panicker",
  "rookie",
] as const;

export type SecondPlayer = (typeof SECOND_PLAYERS)[number];

export async function openTwoPlayerLevel(page: Page, level: number, seed: number, second: SecondPlayer) {
  const persona = second === "random" ? "guardian" : second;
  await openSteppedLevel(page, { level, player: "warrior", seed, buddy: { persona, as: "valkyrie" } });
  if (second === "random") {
    await page.evaluate(() => {
      window.game.controllers.bot.controller.brain = null;
    });
  }
}
