import { expect, type Page, test } from "@playwright/test";
import { TapestryScreen } from "../support/tapestry.ts";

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
