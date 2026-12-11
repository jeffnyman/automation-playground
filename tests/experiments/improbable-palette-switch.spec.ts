import { expect, test } from "@playwright/test";
import { ImprobableScreen } from "../support/improbable-screen.ts";
import { compareInLockstep } from "../support/improbable-random-play.ts";

// How the furniture bug was found. The lockstep checks in
// improbable-play.spec.ts first switched palettes once the game had
// started, rather than before. Played that way, the two games match
// until the first room comes into view, where the furniture is still
// in vice colors on the colodore screen.

test("switching palettes mid-game, the lockstep comparison parts at the first room", async ({ page, browser }) => {
  const other = await browser.newContext();
  try {
    const vice = await ImprobableScreen.open(page, { map: 0, seed: 11 });
    const colodore = await ImprobableScreen.open(await other.newPage(), { map: 0, seed: 11 });
    await vice.switchPalette("vice");
    await colodore.switchPalette("colodore");

    const result = await compareInLockstep([vice, colodore], { seed: 11, steps: 1500, every: 1 });

    test.info().annotations.push({ type: "run", description: JSON.stringify(result.firstDifference) });
    expect(result.firstDifference?.scenes).toEqual(["room", "room"]);
  } finally {
    await other.close();
  }
});
