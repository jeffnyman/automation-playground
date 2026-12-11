import { expect, test } from "@playwright/test";
import { ImprobableScreen, LEFT_OF_ELEVATOR, PLAY_AREA } from "../support/improbable-screen.ts";

// Black-box play: these tests press keys, move the clock and look at
// the canvas, and never read the game's own state.
//
// Every test here gets a fresh browser context rather than the shared
// one in shared-context.ts, because the fake clock belongs to the
// context and keeps its time from one test to the next. A test that
// started where the last one stopped would see different frames.

const MAP = 0;
const SEED = 1;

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
