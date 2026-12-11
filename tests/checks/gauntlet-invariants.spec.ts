import { expect, test } from "../support/shared-context.ts";
import { openSteppedLevel } from "../support/gauntlet.ts";
import { playRandomly } from "../support/gauntlet-invariants.ts";

// Gray-box, without a recording: the warrior plays every level with
// seeded random input while the rules in gauntlet-invariants.ts are
// checked after every frame. A run ends when the warrior dies, leaves
// the level, or reaches the frame limit.
//
// Every run is fully determined by its level and seed, so a violation
// can be replayed exactly. One seed per level runs by default. To
// search harder, set GAUNTLET_SEEDS, for example GAUNTLET_SEEDS=10.

const LEVELS = 17;
const SEEDS = Number(process.env.GAUNTLET_SEEDS ?? 1);
const FRAMES = 60 * 60; // a minute of play

for (let level = 1; level <= LEVELS; level++) {
  for (let seed = 1; seed <= SEEDS; seed++) {
    test(`level ${level}, seed ${seed}: the rules hold under random play`, async ({ page }) => {
      await openSteppedLevel(page, { level, player: "warrior", seed });

      const result = await playRandomly(page, { inputSeed: seed, frames: FRAMES });

      test.info().annotations.push({
        type: "run",
        description: `${result.framesPlayed} frames; ${result.ending}`,
      });
      expect(result.violations).toEqual([]);
    });
  }
}
