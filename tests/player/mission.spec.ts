import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expect, openLocalGame, test } from "./support/local-game.ts";

// The mission, and the whole game. With these, the player is a
// regression test for the entire game: if any change breaks the chain
// from the first elevator to Elvin's door, the player stops winning.

const CHEATS = ["stayforever", "timelord"];

const recordedWin = JSON.parse(
  readFileSync(new URL("../fixtures/improbable-map0-seed1-win.json", import.meta.url), "utf8"),
);

// The game repo's agent won every layout with seeds 1 and 4. For each
// win, this keeps its length, the password it spelled, and a
// fingerprint of its input, step by step.
const wins: { map: number; seed: number; steps: number; password: string; sha256: string }[] = JSON.parse(
  readFileSync(new URL("../fixtures/improbable-wins.json", import.meta.url), "utf8"),
);

const fingerprint = (frames: number[]) => createHash("sha256").update(JSON.stringify(frames)).digest("hex");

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

async function playToWin(page: Page, map: number, seed: number) {
  await openLocalGame(page, { map, seed, cheats: CHEATS });
  const result = await page.evaluate(async () => {
    const h = window.__h;
    const outcome = await h.mission.win();
    return { ...outcome, frames: h.frames.slice() as number[] };
  });
  return { ...result, fingerprint: fingerprint(result.frames) };
}

// Rebuilt piece by piece, the player makes exactly the decisions the
// original did, so its game is the same game, to the step.
test("the player wins layout 0 with seed 1, exactly as the original agent did", async ({ page }) => {
  const expected = wins.find((w) => w.map === 0 && w.seed === 1)!;
  const result = await playToWin(page, 0, 1);
  test.info().annotations.push({ type: "log", description: result.log.slice(-3).join(" / ") });
  expect(result.won).toBe(true);
  expect(result.status).toMatchObject({ scene: "scores", solved: 9, password: expected.password });
  expect(result.frames).toHaveLength(expected.steps);
  expect(result.fingerprint).toBe(expected.sha256);
});

// All eleven layouts, each with two seeds. About eight minutes, so only
// on request.
test.describe("every layout", () => {
  test.skip(!process.env.PLAYER_ALL_LAYOUTS, "set PLAYER_ALL_LAYOUTS=1 to win every layout");
  for (const expected of wins) {
    test(`layout ${expected.map}, seed ${expected.seed}: ${expected.password}`, async ({ page }) => {
      const result = await playToWin(page, expected.map, expected.seed);
      expect(result.won).toBe(true);
      expect(result.status.password).toBe(expected.password);
      expect(result.frames).toHaveLength(expected.steps);
      expect(result.fingerprint).toBe(expected.sha256);
    });
  }
});
