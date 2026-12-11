import { readFileSync } from "node:fs";
import { DEV_URL, expect, openLocalGame, test } from "./support/local-game.ts";
import { seedMathRandom } from "../support/seeded-random.ts";

// The harness is a model of a browser, and an imperfect one. The game
// advances a room transition each time it draws, and draws at most once
// every 30 ms. Under the harness, a transition advances once per 27 ms
// step. So transitions are shorter under the harness than in a browser,
// and a recording made under the harness goes off course in a browser,
// the live site included, as soon as the agent walks into a room.
//
// That doesn't matter to the player, which only ever plays under the
// harness. It does mean the recordings belong to the harness.

const recordedWin = JSON.parse(
  readFileSync(new URL("../fixtures/improbable-map0-seed1-win.json", import.meta.url), "utf8"),
);
// The recorded win walks into its first room during these steps.
const STEPS = 400;

test("a room transition takes more steps in a browser than under the harness", async ({ page, browser }) => {
  // Under the harness.
  await openLocalGame(page, { map: recordedWin.map, seed: recordedWin.seed, cheats: recordedWin.cheats });
  const underHarness = await page.evaluate((frames: number[]) => {
    const h = window.__h;
    return frames.filter((bits) => (h.step(bits), h.game.transitionState)).length;
  }, recordedWin.frames.slice(0, STEPS));

  // In a browser: the same local build, run by the fake clock the way
  // the black-box checks run the live site, with the same input, and
  // looked at through the game's modules only to count.
  const context = await browser.newContext({ reducedMotion: "reduce" });
  try {
    const live = await context.newPage();
    await live.addInitScript(seedMathRandom, recordedWin.seed);
    await live.clock.install({ time: 0 });
    await live.clock.pauseAt(1000);
    await live.addInitScript(() => {
      window.requestAnimationFrame = (callback) => window.setTimeout(() => callback(performance.now()), 16);
      window.cancelAnimationFrame = (handle) => window.clearTimeout(handle);
    });
    await live.goto(`${DEV_URL}?map=${recordedWin.map}&cheats=${recordedWin.cheats.join(",")}`);
    await live.click("#accept");
    await expect(live.locator("#game")).toHaveAttribute("style", /width/, { timeout: 20_000 });
    const source = new URL("src/game.ts", DEV_URL).pathname;
    await live.evaluate(async (source) => {
      const { game } = await import(source);
      (window as any).__inTransition = () => Boolean(game.transitionState);
    }, source);

    const KEYS: [number, string][] = [[1, "ArrowUp"], [2, "ArrowDown"], [4, "ArrowLeft"], [8, "ArrowRight"], [16, "Shift"]];
    let held = 0;
    let inBrowser = 0;
    for (const bits of recordedWin.frames.slice(0, STEPS) as number[]) {
      for (const [bit, key] of KEYS) {
        if (bits & bit && !(held & bit)) await live.keyboard.down(key);
        if (!(bits & bit) && held & bit) await live.keyboard.up(key);
      }
      held = bits;
      // With the clock paused as the game starts, 27 ms is one step.
      await live.clock.runFor(27);
      if (await live.evaluate(() => (window as any).__inTransition())) inBrowser++;
    }

    test.info().annotations.push({
      type: "transition",
      description: `${underHarness} steps under the harness, ${inBrowser} in a browser`,
    });
    expect(underHarness).toBeGreaterThan(0);
    expect(inBrowser).toBeGreaterThan(underHarness);
  } finally {
    await context.close();
  }
});
