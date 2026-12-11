import { chromium, expect, test } from "@playwright/test";
import { ImprobableScreen } from "../support/improbable-screen.ts";
import { compareColorsInLockstep } from "../support/improbable-random-play.ts";
import { PALETTES } from "../support/c64-palettes.ts";

// The same game in another browser engine should look exactly the same
// as in Chromium. Run in the firefox and webkit projects, this plays one
// random game in that browser and in Chromium, in lockstep, and compares
// the colors of every pixel (see compareColorsInLockstep for the one
// exception, the edges of text).
//
// Both games play with the sound off. The game's random numbers depend
// on whether its sounds can start (see the sound check in
// improbable-play.spec.ts), and Playwright's WebKit on Windows has no
// Web Audio at all, so it is always silent.

test("the same silent game plays identically in this browser and in Chromium", async ({ page, browserName }) => {
  test.skip(browserName === "chromium", "compares the other browsers with Chromium");
  const reference = await chromium.launch();
  try {
    const screens = [
      await ImprobableScreen.open(await reference.newPage(), { map: 0, seed: 11, sound: "off" }),
      await ImprobableScreen.open(page, { map: 0, seed: 11, sound: "off" }),
    ];

    const result = await compareColorsInLockstep(screens, PALETTES.vice, { seed: 11, steps: 1000, every: 5 });

    const share = (100 * result.blendedPixels) / (result.blendedPixels + result.pixelsCompared);
    test.info().annotations.push({
      type: "run",
      description: `${result.roomScreens} screens in rooms; ${share.toFixed(2)}% of pixels skipped as blended text`,
    });
    expect(result.roomScreens, "screens compared in rooms").toBeGreaterThan(0);
    expect(result.firstDifference).toBeNull();
  } finally {
    await reference.close();
  }
});
