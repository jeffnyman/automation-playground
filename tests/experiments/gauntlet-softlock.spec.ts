import { expect, test } from "../support/shared-context.ts";
import { playRandomly } from "../support/gauntlet-invariants.ts";
import { openTwoPlayerLevel } from "../support/gauntlet-two-player.ts";

// Would the two-player checks have caught the bug they guard against?
//
// When a player dies, the game used to end the level only if every
// player was dead. A player who had already exited never counted, so a
// level with one exited player and one dead player waited forever. The
// fix added a second check. This test puts the old handler back and
// replays the pinned run from gauntlet-two-player.spec.ts.

test("the old death handler leaves the level stuck, and the rules say so", async ({ page }) => {
  await openTwoPlayerLevel(page, 8, 3, "random");
  await page.evaluate(() => {
    window.game.onPlayerDeath = function () {
      if (this.players.length && this.players.every((p: any) => p.dead)) this.lose();
    };
  });

  const result = await playRandomly(page, { inputSeed: 3, frames: 3 * 60 * 60, seek: [0.9, 0] });

  expect(result.ending).toBe("the level got stuck");
  expect(result.violations.map((v) => v.rule)).toEqual(["the level never ended"]);
});
