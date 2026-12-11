import { readFileSync } from "node:fs";
import { expect, openLocalGame, test } from "./support/local-game.ts";

// The mission, and the whole game. With these, the player is a
// regression test for the entire game: if any change breaks the chain
// from the first elevator to Elvin's door, the player stops winning.

const CHEATS = ["stayforever", "timelord"];

const recordedWin = JSON.parse(
  readFileSync(new URL("../fixtures/improbable-map0-seed1-win.json", import.meta.url), "utf8"),
);

// The player has to steer the pocket computer's pointer to every
// control, and the computer flips and colors each piece at random as
// it comes out of memory. This starts from the recorded win at the
// moment the last piece is found.
test("with every piece found, the player assembles all nine cards", async ({ page }) => {
  await openLocalGame(page, { map: recordedWin.map, seed: recordedWin.seed, cheats: CHEATS });
  const result = await page.evaluate(async (frames: number[]) => {
    const h = window.__h;
    for (const bits of frames) {
      h.step(bits);
      if (h.pc.getFoundedPieces() === 36) break;
    }
    const solvedAll = await h.mission.solveAll();
    return { solvedAll, from: h.status(), log: h.planner.log };
  }, recordedWin.frames);
  expect(result.solvedAll).toBe(true);
  expect(result.from).toMatchObject({ solved: 9, password: "ARTICHOKE" });
});
