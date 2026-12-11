import { expect, test, type Page } from "@playwright/test";
import {
  KEYS,
  levelUrl,
  openSteppedLevel,
  playStepped,
  TRAINING_ONE_WIN as win,
} from "../support/gauntlet.ts";

// Why the checks step the game one frame at a time.
//
// The recording that clears Training One was made one frame at a time,
// and it only works if every input lands on exactly the frame it was
// recorded for. The first test shows how little slack there is. The
// other two replay the same recording with real key presses while the
// game runs on its own clock, the way a person would play it. They are
// expected to fail; if either one ever passes, that is news.

test("one frame of delay loses the run", async ({ page }) => {
  await openSteppedLevel(page, win);
  expect(await playStepped(page, win.frames)).toBeGreaterThan(0);

  await page.reload();
  await openSteppedLevel(page, win);
  const idleFrame = 0;
  expect(await playStepped(page, [idleFrame, ...win.frames])).toBe(-1);
});

test.describe("real time", () => {
  test.setTimeout(120_000);

  test.beforeEach(async ({ page }) => {
    await page.goto(levelUrl(win));
    await expect(page.locator("#help")).toBeVisible();
  });

  test("pressing keys from the test, frame by frame", async ({ page }) => {
    test.fail();

    // Each key change is a round trip from the test to the browser,
    // and each wait is at least as long as asked for, so the input
    // falls further behind the game the longer it runs.
    await page.keyboard.press("Space");
    await watchForExit(page);
    let previous = 0;
    for (const bits of win.frames) {
      await pressChangedKeys(page, previous, bits);
      previous = bits;
      await page.waitForTimeout(1000 / 60);
    }

    await expectExitReached(page);
  });

  test("pressing keys from inside the page, on the display's clock", async ({ page }) => {
    test.fail();

    // The best real time can do: no round trips, the help popup closed
    // and the first input sent in the same animation frame, and every
    // input sent on schedule against the browser's own clock. The game
    // still runs its own loop, though, and the two clocks do not agree
    // on which frame an input belongs to.
    await watchForExit(page);
    await page.evaluate(
      ({ frames, keys }) =>
        new Promise<void>((done) => {
          const codes: Record<string, number> = {
            ArrowUp: 38,
            ArrowDown: 40,
            ArrowLeft: 37,
            ArrowRight: 39,
            Space: 32,
          };
          const send = (type: string, code: string) =>
            document.dispatchEvent(
              new KeyboardEvent(type, {
                key: code === "Space" ? " " : code,
                code,
                keyCode: codes[code],
                bubbles: true,
              } as KeyboardEventInit),
            );

          send("keydown", "Space");
          send("keyup", "Space");

          const start = performance.now();
          let previous = 0;
          let next = 0;
          const tick = (now: number) => {
            const due = Math.min(frames.length, Math.floor(((now - start) * 60) / 1000) + 1);
            for (; next < due; next++) {
              const bits = frames[next];
              for (const [bit, code] of keys) {
                if (bits & bit && !(previous & bit)) send("keydown", code);
                if (!(bits & bit) && previous & bit) send("keyup", code);
              }
              previous = bits;
            }
            if (next < frames.length) requestAnimationFrame(tick);
            else done();
          };
          requestAnimationFrame(tick);
        }),
      { frames: win.frames, keys: KEYS },
    );

    await expectExitReached(page);
  });
});

async function pressChangedKeys(page: Page, previous: number, bits: number) {
  for (const [bit, key] of KEYS) {
    if (bits & bit && !(previous & bit)) await page.keyboard.down(key);
    if (!(bits & bit) && previous & bit) await page.keyboard.up(key);
  }
}

// Notes the game frame on which player one starts to leave through the
// exit. It only reads the game; nothing about how the game runs changes.
function watchForExit(page: Page) {
  return page.evaluate(() => {
    const { game } = window;
    const w = window as unknown as { exitFrame?: number; startFrame: number };
    w.startFrame = game.runner.frame;
    const look = () => {
      if (w.exitFrame === undefined && game.players[0].exiting) w.exitFrame = game.runner.frame;
      requestAnimationFrame(look);
    };
    look();
  });
}

async function expectExitReached(page: Page) {
  const outcome = await page.evaluate(() => {
    const { game } = window;
    const w = window as unknown as { exitFrame?: number; startFrame: number };
    const p = game.players[0];
    return {
      gameFramesPlayed: game.runner.frame - w.startFrame,
      exitFrame: w.exitFrame === undefined ? null : w.exitFrame - w.startFrame,
      x: Math.round(p.x),
      y: Math.round(p.y),
      health: Math.round(p.health),
    };
  });
  test.info().annotations.push({ type: "outcome", description: JSON.stringify(outcome) });

  expect(outcome.exitFrame, `exit reached; recording is ${win.frames.length} frames`).not.toBeNull();
}
