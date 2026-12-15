import { expect, type Page, test } from "@playwright/test";
import { type Journey, TapestryScreen } from "../support/tapestry.ts";
import { CHAPTER_ONE } from "../support/tapestry-routes.ts";

// Tapestry, black-box: what the live site shows, and what it saves.

// A click on the game first starts its sound, by making an
// AudioContext. In a browser without Web Audio (WebKit on Windows, for
// one) that throws, and the click never gets to do anything else. Keys
// don't have the problem: they leave the title before starting sound.
async function clicksNeedWebAudio(page: Page) {
  const hasWebAudio = await page.evaluate(() => "AudioContext" in window);
  test.fail(!hasWebAudio, "without Web Audio, a click on the game does nothing");
}

test.describe("the title screen", () => {
  // Some keys already have a job: M mutes, 1 to 4 set the graphics
  // quality, ~ opens the cheat console. They mustn't also start the
  // game. Any other key does, and so does a click, except on the
  // speaker icon. Starting the game shows the first room's passage.
  for (const key of ["KeyM", "Digit1", "Digit4", "Shift"]) {
    test(`${key} doesn't start the game`, async ({ page }) => {
      const screen = await TapestryScreen.open(page);
      await page.keyboard.press(key);
      await screen.wait(500);
      await expect(screen.passage()).toBeHidden();
    });
  }

  test("M mutes the game, and the game remembers", async ({ page }) => {
    const screen = await TapestryScreen.open(page);
    await page.keyboard.press("KeyM");
    await screen.wait(100);
    expect(await page.evaluate(() => localStorage.getItem("tapestry.muted"))).toBe("1");
  });

  test("the cheat console opens and closes with ~, without starting the game", async ({ page }) => {
    const screen = await TapestryScreen.open(page);
    await page.keyboard.press("Backquote");
    await screen.wait(100);
    await expect(page.locator(".console.visible")).toBeVisible();
    await page.keyboard.press("Backquote");
    await screen.wait(500);
    await expect(page.locator(".console.visible")).toBeHidden();
    await expect(screen.passage()).toBeHidden();
  });

  // Escape closes the console too. But the console's text field closes
  // on the key press, and the same key press then reaches the game's
  // own handler, which no longer sees an open console, and takes it as
  // a key to start the game.
  test("closing the cheat console with Escape doesn't start the game", async ({ page }) => {
    test.fail(true, "Escape closes the console, then starts the game");
    const screen = await TapestryScreen.open(page);
    await page.keyboard.press("Backquote");
    await screen.wait(100);
    await expect(page.locator(".console.visible")).toBeVisible();
    await page.keyboard.press("Escape");
    await screen.wait(500);
    await expect(screen.passage()).toBeHidden();
  });

  test("a click on the speaker icon mutes, and doesn't start the game", async ({ page }) => {
    const screen = await TapestryScreen.open(page);
    await clicksNeedWebAudio(page);
    await page.mouse.click(1259, 20);
    await screen.wait(500);
    expect(await page.evaluate(() => localStorage.getItem("tapestry.muted"))).toBe("1");
    await expect(screen.passage()).toBeHidden();
  });

  for (const key of ["KeyD", "Enter", "Space"]) {
    test(`${key} starts the game`, async ({ page }) => {
      const screen = await TapestryScreen.open(page);
      await page.keyboard.press(key);
      await screen.wait(500);
      await expect(screen.passage()).toContainText("The dead have highways");
    });
  }

  test("a click elsewhere starts the game", async ({ page }) => {
    const screen = await TapestryScreen.open(page);
    await clicksNeedWebAudio(page);
    await page.mouse.click(640, 360);
    await screen.wait(500);
    await expect(screen.passage()).toContainText("The dead have highways");
  });
});

// Plays the first chapter from the title screen, room by room, and
// returns the journey as saved after each room.
async function playChapterOne(screen: TapestryScreen) {
  await screen.page.keyboard.press("KeyD");
  await screen.dismissPassage();
  const saved: Journey[] = [];
  for (const room of [1, 2, 3]) {
    await screen.play(CHAPTER_ONE[room]);
    await screen.holdUntilSaved("R");
    saved.push((await screen.journey())!);
  }
  return saved;
}

test.describe("the first chapter", () => {
  test("plays through from the title, saving the journey at every exit", async ({ page }) => {
    const screen = await TapestryScreen.open(page);
    const saved = await playChapterOne(screen);

    // The room to come back to, counting from 0.
    expect(saved.map((journey) => journey.room)).toEqual([1, 2, 3]);
    // A pass of thread for each loop of time: rooms 1 and 2 were done
    // in one loop, and room 3 needed time to loop once.
    const passes = saved[2].threads.filter((t) => t.room < 3).map((t) => t.segments.length);
    expect(passes).toEqual([1, 1, 2]);
    // Room 4 opens with a passage of its own.
    await expect(screen.passage()).toContainText("The mind is its own place");
  });

  // Under the fake clock, the same keys at the same moments make the
  // same game. The saved journey shows it: every point of the path, in
  // every loop, to the pixel.
  test("plays the same way every time, to the pixel", async ({ page, browser }) => {
    const other = await browser.newContext();
    try {
      const first = await playChapterOne(await TapestryScreen.open(page));
      const second = await playChapterOne(await TapestryScreen.open(await other.newPage()));
      expect(second.at(-1)).toEqual(first.at(-1));
    } finally {
      await other.close();
    }
  });

  // The last room brings your past selves home, each from where it
  // last stood. That's where its loop ended: a past self replays one
  // loop, then stays put. So when the wraith leaves room 3 in its
  // second loop, the one past self is saved at the end of the first
  // loop's pass. (The route paces right to the end of that loop, so
  // this isn't just where it started.)
  test("leaves each past self where its loop ended", async ({ page }) => {
    const screen = await TapestryScreen.open(page);
    const journey = (await playChapterOne(screen)).at(-1)!;
    const thread = journey.threads.find((t) => t.room === 2)!;
    const [, selves] = journey.leftBehind.find(([room]) => room === 2)!;
    const earlierLoops = thread.segments.slice(0, -1);
    expect(selves).toHaveLength(earlierLoops.length);
    selves.forEach((self, i) => {
      const pass = earlierLoops[i].p;
      expect({ x: self.x, y: self.y }).toEqual({ x: pass.at(-2), y: pass.at(-1) });
    });
  });

  test("progress survives a reload, and the title picks up at room 4", async ({ page }) => {
    const screen = await TapestryScreen.open(page);
    await playChapterOne(screen);
    await page.reload();
    await screen.wait(500);
    await expect(screen.passage()).toBeHidden();
    await page.keyboard.press("KeyD");
    await screen.wait(500);
    await expect(screen.passage()).toContainText("The mind is its own place");
  });
});
