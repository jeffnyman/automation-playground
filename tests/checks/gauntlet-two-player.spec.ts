import { expect, test } from "../support/shared-context.ts";
import { playRandomly } from "../support/gauntlet-invariants.ts";
import { openTwoPlayerLevel, SECOND_PLAYERS } from "../support/gauntlet-two-player.ts";

// Two players, the warrior and the valkyrie, play every level while the
// rules in gauntlet-invariants.ts are checked after every frame. On top
// of the rules for each player, two come from the game's own comments on
// its two-player fixes: players on the map never overlap, and once every
// player has died or exited, the level ends.
//
// The valkyrie takes turns being driven by random input and by each of
// the game's buddy personas. Both players head for the exit some of the
// time, so that runs reach the exit at all.

const LEVELS = 17;
const SEEDS = Number(process.env.GAUNTLET_SEEDS ?? 1);
const FRAMES = 60 * 60;

for (let level = 1; level <= LEVELS; level++) {
  for (let seed = 1; seed <= SEEDS; seed++) {
    const second = SECOND_PLAYERS[(level + seed) % SECOND_PLAYERS.length];
    test(`level ${level}, seed ${seed}, valkyrie ${second}: the rules hold for two players`, async ({ page }) => {
      await openTwoPlayerLevel(page, level, seed, second);

      const result = await playRandomly(page, { inputSeed: seed, frames: FRAMES, seek: 0.5 });

      const { exits, deaths } = result.coverage;
      test.info().annotations.push({
        type: "run",
        description: `${result.framesPlayed} frames; ${result.ending}; ${exits} exits, ${deaths} deaths`,
      });
      expect(result.coverage.players, "players in the game").toBe(2);
      expect(result.violations).toEqual([]);
    });
  }
}

// The situation behind one of the game's two-player bugs: one player
// exits and the other dies, which once left the level waiting forever
// for a player who could never finish. Random play rarely gets there,
// so this pins a run that does, found by a wider sweep. It checks that
// the run still gets there, so it can never pass without testing the
// situation.
test("level 8, seed 3: when one player exits and the other dies, the level ends", async ({ page }) => {
  await openTwoPlayerLevel(page, 8, 3, "random");

  const result = await playRandomly(page, { inputSeed: 3, frames: 3 * 60 * 60, seek: [0.9, 0] });

  expect(result.coverage.players, "players in the game").toBe(2);
  expect(result.coverage.exits, "a player exited").toBeGreaterThan(0);
  expect(result.coverage.deaths, "a player died").toBeGreaterThan(0);
  expect(result.ending).toBe("the players left the level");
  expect(result.violations).toEqual([]);
});
