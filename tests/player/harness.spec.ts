import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expect, openLocalGame, test } from "./support/local-game.ts";
import { FIRE, RIGHT } from "./support/harness.ts";

// Taking control: the checks that the harness really does hold the
// game's controls, and that a game under it is repeatable.

const CHEATS = ["stayforever", "timelord"];

// The game repo's own completion agent won map 0 with seed 1, with
// invincibility and a frozen clock, and saved every step's input.
const win = JSON.parse(readFileSync(new URL("../fixtures/improbable-map0-seed1-win.json", import.meta.url), "utf8"));

test("the game only moves when the harness steps it", async ({ page }) => {
  await openLocalGame(page, { map: 0, seed: 1, cheats: CHEATS });
  const steps = () => page.evaluate(() => window.__h.gameTime.getSFC());

  const before = await steps();
  await page.waitForTimeout(500);
  expect(await steps(), "steps after half a second of real time").toBe(before);

  await page.evaluate(() => window.__h.run(0, 10));
  expect(await steps()).toBe(before + 10);
});

test("the opening speech ends on the same step every time", async ({ page, browser }) => {
  const speechLength = async (p: typeof page) => {
    await openLocalGame(p, { map: 0, seed: 1, cheats: CHEATS });
    return p.evaluate(() => {
      const h = window.__h;
      h.until(() => h.scene() === "elevator", 600);
      return h.frames.length;
    });
  };
  const other = await browser.newContext();
  try {
    const first = await speechLength(page);
    const second = await speechLength(await other.newPage());
    // The speech is a 6.5 second timer, started on the first step, and
    // a step is 27 ms.
    expect(first).toBe(1 + Math.ceil(6500 / 27));
    expect(second).toBe(first);
  } finally {
    await other.close();
  }
});

// Drawing rolls dice: a zapping robot's beam flickers at random. If
// drawing could move the dice, the dice would depend on how often
// someone looked at the game, and anything that later rolls them could
// play out differently. The harness puts the dice back after every
// drawing, so the first 1,500 steps of the recorded win (the first robot
// zaps at step 353) end in the same state either way, dice included.
//
// With invincibility on, little that matters rolls dice once the game
// has started, so the recorded win happens to survive even without
// this. Putting the dice back makes that a guarantee, not luck.
async function playRecordedStart(page: Page, { draw, restoreDice }: { draw: boolean; restoreDice: boolean }) {
  await openLocalGame(page, { map: win.map, seed: win.seed, cheats: win.cheats });
  return page.evaluate(
    ({ frames, draw, restoreDice }) => {
      const h = window.__h;
      h.draw = draw;
      h.restoreDiceAfterDrawing = restoreDice;
      for (const bits of frames) h.step(bits);
      return { dice: h.dice.get(), ...h.status() };
    },
    { frames: (win.frames as number[]).slice(0, 1500), draw, restoreDice },
  );
}

test("drawing every step plays the same game as drawing only when needed", async ({ page, browser }) => {
  const other = await browser.newContext();
  try {
    const sparse = await playRecordedStart(page, { draw: false, restoreDice: true });
    const everyStep = await playRecordedStart(await other.newPage(), { draw: true, restoreDice: true });
    expect(everyStep).toEqual(sparse);
  } finally {
    await other.close();
  }
});

test("without putting the dice back, drawing moves them", async ({ page, browser }) => {
  const other = await browser.newContext();
  try {
    const sparse = await playRecordedStart(page, { draw: false, restoreDice: false });
    const everyStep = await playRecordedStart(await other.newPage(), { draw: true, restoreDice: false });
    expect(everyStep.dice).not.toBe(sparse.dice);
  } finally {
    await other.close();
  }
});

// The game latches a key to use up a press where repeating it would be
// wrong: a jump in the elevator scene, a lift reaching a station, a
// click on the pocket computer. (In rooms, holding fire keeps the agent
// somersaulting, as in the original.) A harness that ignored the latch
// would jump again on every step fire is held.
test("in the elevator, holding fire jumps once, until fire is let go", async ({ page }) => {
  await openLocalGame(page, { map: 0, seed: 1, cheats: CHEATS });
  const jumps = await page.evaluate(
    ({ FIRE, RIGHT }) => {
      const h = window.__h;
      h.until(() => h.scene() === "elevator", 600);
      let count = 0;
      let jumping = false;
      const hold = (bits: number, steps: number) => {
        for (let i = 0; i < steps; i++) {
          h.step(bits);
          const now = h.agent.action === "jump";
          if (now && !jumping) count++;
          jumping = now;
        }
      };
      hold(RIGHT | FIRE, 80);
      const held = count;
      hold(RIGHT, 1);
      hold(RIGHT | FIRE, 40);
      return { held, afterRelease: count };
    },
    { FIRE, RIGHT },
  );
  expect(jumps.held).toBe(1);
  expect(jumps.afterRelease).toBe(2);
});

// Played back under this harness, the recorded win must win the same
// game.

test("a recorded win replays to Elvin's door", async ({ page }) => {
  await openLocalGame(page, { map: win.map, seed: win.seed, cheats: win.cheats });

  const result = await page.evaluate((frames) => window.__h.replay(frames), win.frames as number[]);

  test.info().annotations.push({ type: "run", description: JSON.stringify(result.firstStepIn) });
  expect(result.status.pieces).toBe(36);
  expect(result.status.password).toBe("ARTICHOKE");
  expect(result.firstStepIn).toHaveProperty("elvin");
});
