import type { Page } from "@playwright/test";
import { Kit } from "./support/kit.ts";
import { DEV_URL, idle, openGame, prepare, SOURCE, state, test } from "./support/local-tapestry.ts";
import { waking } from "./support/waking.ts";

// Saved progress. Going through an exit saves the journey. The plain
// address then offers to continue from the title, or (N twice, or two
// clicks on its line) to begin again. Addresses naming a room neither
// load nor save. As in the original, this is one journey through the
// title screen, in one page.

const SAVE_KEY = "tapestry.journey";

const look = (page: Page) =>
  page.evaluate(
    async ([source, key]) => {
      const { echoRoom } = await import(`${source}echo/echo.ts`);
      const { gc } = await import(`${source}core/config.ts`);
      const { journey } = await import(`${source}weave/journey.ts`);
      const { splashScreen } = await import(`${source}scene/splash-screen.ts`);
      const t0 = journey.threads().find((t: any) => t.room === 0);
      return {
        title: gc.splashScreen as boolean,
        resuming: splashScreen.resuming() as boolean,
        passage: !!document.querySelector(".quote-overlay.visible"),
        room: echoRoom.state().room + 1,
        ending: echoRoom.atEnding() as boolean,
        woven0: t0 ? t0.segments.reduce((n: number, seg: unknown[]) => n + seg.length, 0) : 0,
        saved: localStorage.getItem(key),
      };
    },
    [SOURCE, SAVE_KEY] as const,
  );

// What a check reports: everything but the save itself, which is long.
const brief = (a: Awaited<ReturnType<typeof look>>) => ({ ...a, saved: !!a.saved });

const putSave = (page: Page, value: string | null) =>
  page.evaluate(([key, v]) => localStorage.setItem(key, v!), [SAVE_KEY, value] as const);

test("saved progress", async ({ page }) => {
  const t = new Kit(page);
  // Loads an address, and lets the original's 700 ms pass.
  const load = async (address = DEV_URL) => {
    await page.goto(address);
    await prepare(page);
  };

  // A new journey: play room 1 through its exit.
  await openGame(page);
  let a = await look(page);
  await t.check("with nothing saved, the title offers a new journey", a.title && !a.resuming && a.saved === null, brief(a));
  await page.keyboard.press("ArrowRight");
  await prepare(page);
  const played = new Kit(page, { assert: false });
  await waking(played);
  await idle(page, 300);
  a = await look(page);
  await t.check(
    "room 1 played through to its exit",
    played.results.every((r) => r.ok) && a.room === 2,
    played.results.filter((r) => !r.ok),
  );
  const saved = a.saved!;
  const parsed = saved && JSON.parse(saved);
  await t.check(
    "going through the exit saves the journey: room 2 next, room 1's thread woven",
    parsed?.room === 1 && parsed.threads.some((x: any) => x.room === 0 && x.segments.length > 0),
    parsed && { room: parsed.room, threads: parsed.threads.length },
  );
  await t.check("the save is small (under 20 KB for one room)", !!saved && saved.length < 20000, { length: saved?.length });
  const steps0 = parsed?.threads.find((x: any) => x.room === 0)?.steps;
  await t.check("...and keeps the time spent in room 1 (for the weave speed)", steps0 > 60 && steps0 < 60 * 60, { steps0 });
  const woven = a.woven0;

  // Coming back: the title offers to continue.
  await load();
  a = await look(page);
  await t.check(
    "reloading, the title offers to continue, on room 2, with room 1's thread back",
    a.title && a.resuming && a.room === 2 && a.woven0 > 0 && Math.abs(a.woven0 - woven) <= 1,
    { ...brief(a), woven },
  );
  await page.keyboard.press("ArrowRight");
  await idle(page, 300);
  a = await look(page);
  await t.check("a key continues: room 2 (which has no passage)", !a.title && !a.passage && a.room === 2, brief(a));
  const room2 = await state(page);
  await t.check("...standing at room 2's start", room2.x < 4 && room2.y <= 2, room2);

  // Beginning again with N: the first asks, the second forgets.
  await load();
  await page.keyboard.press("KeyN");
  await idle(page, 200);
  a = await look(page);
  await t.check("N once asks first: still on the title, the save kept", a.title && a.resuming && a.saved === saved, brief(a));
  await page.keyboard.press("KeyN");
  await idle(page, 300);
  a = await look(page);
  await t.check(
    "N again begins again: room 1 with its passage, the save gone, nothing woven",
    !a.title && a.passage && a.room === 1 && a.saved === null && a.woven0 === 0,
    brief(a),
  );
  await load();
  a = await look(page);
  await t.check("...and reloading after that, the title offers a new journey", a.title && !a.resuming && a.room === 1, brief(a));

  // Asking, then pressing another key, just continues.
  await putSave(page, saved);
  await load();
  await page.keyboard.press("KeyN");
  await page.keyboard.press("ArrowRight");
  await idle(page, 300);
  a = await look(page);
  await t.check("N then another key continues instead (room 2, the save kept)", !a.title && a.room === 2 && a.saved === saved, brief(a));

  // The same with the mouse, on the "N to begin again" line.
  await load();
  const box = (await page.locator("canvas").boundingBox())!;
  // Finds the clickable box by probing the line's row (game y 82 to
  // 100), right to left.
  const line = await page.evaluate(async (source) => {
    const { splashScreen } = await import(`${source}scene/splash-screen.ts`);
    for (let x = 1280; x > 0; x -= 4) if (splashScreen.onBeginAgain(x, 90)) return x - 30;
    return null;
  }, SOURCE);
  await t.check('the "N to begin again" line is there to click', line !== null, { line });
  const at = { x: box.x + (box.width * (line ?? 0)) / 1280, y: box.y + box.height * ((720 - 90) / 720) };
  await page.mouse.move(at.x, at.y);
  const cursor = await page.evaluate(() => document.querySelector("canvas")!.style.cursor);
  await t.check("over it, the pointer becomes a hand", cursor === "pointer", { cursor });
  await page.mouse.click(at.x, at.y);
  await idle(page, 200);
  a = await look(page);
  await t.check("a click on it asks first", a.title && a.saved === saved, brief(a));
  await page.mouse.click(at.x, at.y);
  await idle(page, 300);
  a = await look(page);
  await t.check("a second click begins again", !a.title && a.room === 1 && a.saved === null, brief(a));

  // Addresses naming a room leave the save alone.
  await putSave(page, saved);
  await load(`${DEV_URL}?room=5`);
  a = await look(page);
  await t.check(
    "?room=5 starts on room 5, not the saved room, and leaves the save as it was",
    a.room === 5 && !a.title && a.saved === saved && a.woven0 === 0,
    brief(a),
  );

  // A damaged save is set aside: a new journey, no errors.
  await putSave(page, '{"v":1,"room":');
  await load();
  a = await look(page);
  await t.check("a damaged save: the title offers a new journey", a.title && !a.resuming && a.room === 1, brief(a));

  // Saved at the ending: continuing weaves the tapestry, with room 1's
  // thread in it.
  await putSave(page, JSON.stringify({ ...JSON.parse(saved), room: 29 }));
  await load();
  a = await look(page);
  await t.check("saved at the ending, the title offers to continue to it", a.title && a.resuming && a.ending, brief(a));
  await page.keyboard.press("ArrowRight");
  await idle(page, 500);
  a = await look(page);
  await t.check("...and a key goes on to the ending, with room 1's thread", !a.title && a.ending && a.woven0 > 0, brief(a));
});
