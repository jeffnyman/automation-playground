import { expect, test } from "@playwright/test";
import { GAMES } from "../support/games.ts";
import { type Journey, KEYS, SAVE_KEY } from "../support/tapestry.ts";
import { CHAPTER_ONE } from "../support/tapestry-routes.ts";

// The same route through room 1, played in real time: keys held with
// ordinary waits instead of the fake clock. The game steps 60 times a
// second by the real clock, and a key held for "220 ms" lands on
// whichever steps the browser happens to be at. So the path the game
// saves differs from run to run, and sometimes the route doesn't make
// it at all.
//
// Tapestry's own room checker gets around this differently: it doesn't
// fake the clock, but holds keys for counted game steps through a hook
// the game provides. That comes later in the series.

const RUNS = 5;

test(`room 1 played in real time doesn't repeat (${RUNS} runs)`, async ({ browser }) => {
  test.setTimeout(120_000);
  const paths: string[] = [];
  let finished = 0;
  for (let run = 0; run < RUNS; run++) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    try {
      const page = await context.newPage();
      await page.goto(GAMES.tapestry);
      await page.waitForTimeout(1000);
      await page.keyboard.press("KeyD");
      await page.waitForTimeout(1200);
      await page.keyboard.press("Enter");
      await page.waitForTimeout(300);
      for (const [keys, ms] of CHAPTER_ONE[1]) {
        const codes = [...keys].map((k) => KEYS[k as keyof typeof KEYS]);
        for (const code of codes) await page.keyboard.down(code);
        await page.waitForTimeout(ms);
        for (const code of codes) await page.keyboard.up(code);
      }
      await page.keyboard.down("ArrowRight");
      await page.waitForTimeout(3000);
      const text = await page.evaluate((key) => localStorage.getItem(key), SAVE_KEY);
      const journey: Journey | null = text ? JSON.parse(text) : null;
      if (journey?.room === 1) finished++;
      paths.push(JSON.stringify(journey?.threads[0]?.segments ?? null));
    } finally {
      await context.close();
    }
  }
  const distinct = new Set(paths).size;
  test.info().annotations.push({ type: "runs", description: `${finished} of ${RUNS} finished the room; ${distinct} different paths` });
  expect(distinct).toBeGreaterThan(1);
});
