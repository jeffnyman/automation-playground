import { expect, test } from "@playwright/test";
import { openSteppedLevel, playStepped, TRAINING_ONE_WIN as win } from "../support/gauntlet.ts";

// Gray-box: the game exposes its state as window.game, so the test can
// take over the clock, feed input one frame at a time, and read the
// result straight from the game's own objects.

test("a recorded run clears Training One", async ({ page }) => {
  await openSteppedLevel(page, win);

  const exitAt = await playStepped(page, win.frames);

  expect(exitAt).toBeGreaterThan(0);
});

// Training One's outcome does not depend on the random rolls: the
// recording above clears it whatever the seed. The rolls show up in
// smaller things, like the direction and animation frame each ghost
// starts with, so that is where seeding can be seen to work.
test("the seed decides the random parts of the game", async ({ browser }) => {
  const ghostsFor = async (seed: number) => {
    const page = await browser.newPage();
    await openSteppedLevel(page, { ...win, seed });
    const ghosts = await page.evaluate(() =>
      window.game.map.entities
        .filter((e: any) => e.monster)
        .map((e: any) => ({ dir: e.dir, dx: e.dx, dy: e.dy, df: e.df })),
    );
    await page.close();
    return ghosts;
  };

  const first = await ghostsFor(1);

  expect(first.length).toBeGreaterThan(0);
  expect(await ghostsFor(1)).toEqual(first);
  expect(await ghostsFor(2)).not.toEqual(first);
});
