import { expect, test } from "@playwright/test";
import { ImprobableScreen, LEFT_OF_ELEVATOR, PLAY_AREA } from "../support/improbable-screen.ts";
import { compareColorsInLockstep, compareInLockstep } from "../support/improbable-random-play.ts";
import { PALETTES, type PaletteName } from "../support/c64-palettes.ts";
import { canvasColors } from "../support/canvas.ts";

// Black-box play: these tests press keys, move the clock and look at
// the canvas, and never read the game's own state.
//
// Every test here gets a fresh browser context rather than the shared
// one in shared-context.ts, because the fake clock belongs to the
// context and keeps its time from one test to the next. A test that
// started where the last one stopped would see different frames.

const MAP = 0;
const SEED = 1;

// Most random games never get out of the elevator, so the random-play
// checks play one that does: seed 11 walks into a room about 800 steps
// in. They check that it still does, so they can't pass without
// comparing rooms.
const PLAY_SEED = 11;

test("down takes the elevator to the next corridor, where it stops", async ({ page }) => {
  const screen = await ImprobableScreen.open(page, { map: MAP, seed: SEED });
  const before = await screen.fingerprint(PLAY_AREA);

  await screen.hold(["ArrowDown"], 2);
  const travelled = await screen.settle(PLAY_AREA);

  expect(travelled, "steps the elevator moved for").toBeGreaterThan(0);
  expect(await screen.fingerprint(PLAY_AREA)).not.toBe(before);
  expect(await screen.scene()).toBe("elevator");
});

test("the agent walks into a room and back out to the same corridor", async ({ page }) => {
  const screen = await ImprobableScreen.open(page, { map: MAP, seed: SEED });
  await screen.hold(["ArrowDown"], 2);
  await screen.settle(PLAY_AREA);
  const corridor = await screen.fingerprint(LEFT_OF_ELEVATOR);

  await screen.holdUntil(["ArrowRight"], async () => (await screen.scene()) === "room", 200);
  await screen.ticks(40);
  await screen.holdUntil(["ArrowLeft"], async () => (await screen.scene()) === "elevator", 200);
  await screen.ticks(40);

  expect(await screen.fingerprint(LEFT_OF_ELEVATOR)).toBe(corridor);
});

test("the pocket computer maps a room once the agent has been in it", async ({ page }) => {
  const screen = await ImprobableScreen.open(page, { map: MAP, seed: SEED });
  await screen.hold(["ArrowDown"], 2);
  await screen.settle(PLAY_AREA);
  const unexplored = await screen.mapPixels();

  await screen.holdUntil(["ArrowRight"], async () => (await screen.scene()) === "room", 200);
  await screen.ticks(40);
  await screen.holdUntil(["ArrowLeft"], async () => (await screen.scene()) === "elevator", 200);
  await screen.ticks(40);

  expect(await screen.mapPixels()).toBeGreaterThan(unexplored);
});

// Found by the lockstep checks below, when they still switched palettes
// in the middle of a game: furniture is colored once, in the palette in
// use when the game starts, and keeps those colors after a switch until
// the page is reloaded. It's marked as failing until the game is fixed,
// at which point Playwright will report that it unexpectedly passed.
test("switching palettes in a room recolors everything in it", async ({ page }) => {
  test.fail(true, "furniture keeps the palette the game started with");
  const screen = await ImprobableScreen.open(page, { map: MAP, seed: SEED });
  await screen.hold(["ArrowDown"], 2);
  await screen.settle(PLAY_AREA);
  await screen.holdUntil(["ArrowRight"], async () => (await screen.scene()) === "room", 200);
  await screen.ticks(40);

  await screen.switchPalette("colodore");

  const stray = (await canvasColors(page)).filter((color) => !(PALETTES.colodore as readonly string[]).includes(color));
  expect(stray, "colors on screen that aren't in the colodore palette").toEqual([]);
});

// Found while comparing browsers: the game draws a random number each
// time it asks for a robot's zap sound, and keeps asking, frame after
// frame, until a sound starts. With the sound off, no sound ever starts,
// so the game draws more random numbers than it does with the sound on,
// and everything random after that plays out differently. It's marked
// as failing until the game is fixed.
test("turning the sound off plays the same game", async ({ page, browser, browserName }) => {
  test.skip(browserName !== "chromium", "the other browsers here have no Web Audio to turn off");
  test.fail(true, "the game draws extra random numbers while a zap sound can't start");
  const other = await browser.newContext();
  try {
    const screens = [
      await ImprobableScreen.open(page, { map: MAP, seed: PLAY_SEED, sound: "on" }),
      await ImprobableScreen.open(await other.newPage(), { map: MAP, seed: PLAY_SEED, sound: "off" }),
    ];

    const result = await compareColorsInLockstep(screens, PALETTES.vice, { seed: PLAY_SEED, steps: 1500, every: 5 });

    expect(result.roomScreens, "screens compared in rooms").toBeGreaterThan(0);
    expect(result.firstDifference).toBeNull();
  } finally {
    await other.close();
  }
});

// The same game on two palettes should differ only in its colors. So
// two games played in lockstep, with the same keys on the same steps,
// should show the same shapes on every frame. Comparing vice with
// itself first shows the runs are repeatable at all; without that, a
// difference could just be the test.

for (const palette of Object.keys(PALETTES) as PaletteName[]) {
  test(`random play on ${palette} draws the same frames as on vice, recolored`, async ({ page, browser, browserName }) => {
    test.skip(browserName !== "chromium", "other browsers are compared with Chromium in improbable-engines.spec.ts");
    const other = await browser.newContext();
    try {
      const screens = [
        await ImprobableScreen.open(page, { map: MAP, seed: PLAY_SEED, palette: "vice" }),
        await ImprobableScreen.open(await other.newPage(), { map: MAP, seed: PLAY_SEED, palette }),
      ];

      const result = await compareInLockstep(screens, { seed: PLAY_SEED, steps: 1500, every: 5 });

      test.info().annotations.push({
        type: "run",
        description: `${result.distinctScreens} different screens, ${result.roomScreens} of them in rooms`,
      });
      expect(result.roomScreens, "screens compared in rooms").toBeGreaterThan(0);
      expect(result.firstDifference).toBeNull();
    } finally {
      await other.close();
    }
  });
}
