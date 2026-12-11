import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { GAMES } from "./support/games.ts";
import { seedMathRandom } from "./support/seeded-random.ts";

// Gray-box: the game exposes its state as window.game, so the test can
// take over the clock, feed input one frame at a time, and read the
// result straight from the game's own objects.

interface Recording {
  level: number;
  player: string;
  seed: number;
  frames: number[];
}

const win: Recording = JSON.parse(
  readFileSync(new URL("./fixtures/gauntlet-training1-win.json", import.meta.url), "utf8"),
);

declare global {
  interface Window {
    // The game's objects are untyped JavaScript.
    game: any;
  }
}

async function openLevel(page: Page, { level, player, seed }: Omit<Recording, "frames">) {
  await page.addInitScript(seedMathRandom, seed);

  // The game only rolls for a pain sound once the previous one has
  // finished playing. Audio runs on real time, so reporting every
  // sound as finished keeps the number of random rolls repeatable.
  await page.addInitScript(() => {
    Object.defineProperty(HTMLMediaElement.prototype, "ended", { get: () => true });
  });

  await page.goto(`${GAMES.gauntlet}?level=${level}&player=${player}`);
  await page.waitForFunction(() => window.game?.map && window.game.is("help"));

  // Stop the engine's own loop so the test decides when a frame runs.
  // The loop may already have one frame scheduled, so let it run out
  // while the level's help popup still has the game paused.
  await page.evaluate(async () => {
    window.game.runner.stop();
    for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(r));
    window.game.runner.frame = 0;
    window.game.resume();
  });
}

// Plays input frames (bits: up 1, down 2, left 4, right 8, fire 16)
// and returns the frame on which player one started leaving through
// the exit, or -1 if they never did.
function play(page: Page, frames: number[]) {
  return page.evaluate((frames) => {
    const { game } = window;
    const p = game.players[0];
    let exitAt = -1;
    frames.forEach((bits, i) => {
      p.moveUp((bits & 1) !== 0);
      p.moveDown((bits & 2) !== 0);
      p.moveLeft((bits & 4) !== 0);
      p.moveRight((bits & 8) !== 0);
      p.fire((bits & 16) !== 0);
      game.runner.update(game.runner.dstep);
      if (exitAt < 0 && p.exiting) exitAt = i + 1;
    });
    return exitAt;
  }, frames);
}

test("a recorded run clears Training One", async ({ page }) => {
  await openLevel(page, win);

  const exitAt = await play(page, win.frames);

  expect(exitAt).toBeGreaterThan(0);
});

// Training One's outcome does not depend on the random rolls: the
// recording above clears it whatever the seed. The rolls show up in
// smaller things, like the direction and animation frame each ghost
// starts with, so that is where seeding can be seen to work.
test("the seed decides the random parts of the game", async ({ browser }) => {
  const ghostsFor = async (seed: number) => {
    const page = await browser.newPage();
    await openLevel(page, { ...win, seed });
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
