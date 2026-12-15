import type { Page } from "@playwright/test";
import { Kit } from "./support/kit.ts";
import { idle, openGame, openRoom, SOURCE, test, untilPassageReady } from "./support/local-tapestry.ts";

// The title screen: what starts the game and what doesn't. The original
// checks these in five fresh pages, and so do these, one test each.

const look = (page: Page) =>
  page.evaluate(async (source) => {
    const { echoRoom } = await import(`${source}echo/echo.ts`);
    const { gc } = await import(`${source}core/config.ts`);
    return {
      title: gc.splashScreen as boolean,
      passage: !!document.querySelector(".quote-overlay.visible"),
      room: echoRoom.state().room + 1,
      frame: echoRoom.state().frame,
      muted: gc.muted as boolean,
    };
  }, SOURCE);

const takeRestart = (page: Page) =>
  page.evaluate(async (source) => (await import(`${source}echo/echo.ts`)).echoRoom.takeRestart(), SOURCE);

test("keys on the title", async ({ page }) => {
  await openGame(page);
  const t = new Kit(page);
  let a = await look(page);
  await t.check("the plain address opens on the title, with the thread not running", a.title && !a.passage && a.frame === 0, a);
  for (const [key, what] of [
    ["KeyM", "M (mute)"],
    ["Digit2", "2 (graphics quality)"],
    ["Shift", "Shift alone"],
  ]) {
    await page.keyboard.press(key);
    a = await look(page);
    await t.check(`${what} leaves you on the title`, a.title, a);
  }
  await page.keyboard.press("KeyM"); // unmute
  await page.keyboard.press("ArrowRight");
  await idle(page, 300);
  a = await look(page);
  await t.check("an arrow key leaves the title, and the first passage opens", !a.title && a.passage && a.room === 1, a);
  await idle(page, 400);
  await t.check("the same key press doesn't also dismiss the passage", (await look(page)).passage);
  await untilPassageReady(page);
  await page.keyboard.press("Enter");
  await idle(page, 400);
  await page.keyboard.press("KeyX");
  await idle(page, 200);
  a = await look(page);
  await t.check("in the room, keys never bring the passage back", !a.passage && !a.title, a);
});

test("the console and a click on the title", async ({ page }) => {
  await openGame(page);
  const t = new Kit(page);
  await page.keyboard.press("Backquote");
  await idle(page, 200);
  await page.keyboard.type("xyz");
  let a = await look(page);
  await t.check("~ opens the console, and typing in it leaves you on the title", a.title, a);
  await page.keyboard.press("Backquote");
  await page.mouse.click(640, 360);
  await idle(page, 300);
  a = await look(page);
  await t.check("a click leaves the title", !a.title && a.passage, a);
});

test("R on the title", async ({ page }) => {
  await openGame(page);
  const t = new Kit(page);
  await page.keyboard.press("KeyR");
  await idle(page, 300);
  const a = await look(page);
  await t.check("R leaves the title like any key", !a.title && a.passage, a);
  await untilPassageReady(page);
  await page.keyboard.press("Enter");
  await idle(page, 300);
  await t.check("...without starting room 1 over behind the passage", !(await takeRestart(page)));
});

// The speaker icon (top right) is a mute button, and the choice is
// remembered.
test("the speaker icon on the title", async ({ page }) => {
  await openGame(page);
  const t = new Kit(page);
  const box = (await page.locator("canvas").boundingBox())!;
  const speaker = { x: box.x + box.width * (1262 / 1280), y: box.y + box.height * (20 / 720) };
  const cursorAt = async (x: number, y: number) => {
    await page.mouse.move(x, y);
    return page.evaluate(() => document.querySelector("canvas")!.style.cursor);
  };
  await t.check(
    "over the speaker icon, the pointer becomes a hand; elsewhere it doesn't",
    (await cursorAt(speaker.x, speaker.y)) === "pointer" && (await cursorAt(box.x + 640, box.y + 360)) === "",
  );
  let a = await look(page);
  const before = a.muted;
  await page.mouse.click(speaker.x, speaker.y);
  await idle(page, 200);
  a = await look(page);
  await t.check("clicking the speaker icon mutes, and leaves you on the title", a.muted === !before && a.title && !a.passage, a);
  await t.reload();
  a = await look(page);
  await t.check("reloading the page, it stays muted", a.muted === !before, a);
  await page.keyboard.press("KeyM");
  a = await look(page);
  await t.check("M unmutes it, the same setting as the icon", a.muted === before && a.title, a);
  await page.mouse.click(speaker.x, speaker.y);
  await page.mouse.click(speaker.x, speaker.y);
  await idle(page, 200);
  a = await look(page);
  await t.check("two clicks on the icon: back as it was, still on the title", a.muted === before && a.title, a);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await idle(page, 300);
  a = await look(page);
  await t.check("a click anywhere else still leaves the title", !a.title && a.passage, a);
});

test("an address with a room skips the title", async ({ page }) => {
  await openRoom(page, 3);
  const t = new Kit(page);
  const a = await look(page);
  await t.check("?room=3 skips the title and starts on room 3", !a.title && a.room === 3, a);
});
