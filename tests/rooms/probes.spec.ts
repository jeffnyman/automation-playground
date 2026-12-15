import { FOLLOW, Kit } from "./support/kit.ts";
import { DEV_URL, expect, openRoom, test } from "./support/local-tapestry.ts";
import { liftJumpProbe, wallClimbProbe } from "./support/reach.ts";

const SOURCE = new URL("src/", DEV_URL).pathname;

// Checks of the checks. A shortcut probe says a room can't be done the
// wrong way, and passes when the wrong way fails. That only means
// something if the probe would notice the wrong way working. So these
// break a room on purpose, while the game runs, and see whether the
// probe notices.

// Room 4's door opens while its plate is pressed. Changed so it opens
// while the plate is free, anyone can walk straight out.
async function breakRoomFour(page: import("@playwright/test").Page) {
  await openRoom(page, 4);
  await page.evaluate(async (source) => {
    const { ROOMS } = await import(`${source}echo/rooms.ts`);
    ROOMS[3].gates[0].when = "released";
  }, SOURCE);
  // Starting the room over builds it again from the changed plan.
  const t = new Kit(page);
  await t.fresh();
  return t;
}

test("with room 4's door broken open, the alone probe notices", async ({ page }) => {
  const t = await breakRoomFour(page);
  const s = await t.leave();
  // The probe requires room 4 and a stop at the door. Here neither holds.
  expect(s.room === 4 && s.x < 24).toBe(false);
});

// The original probe holds right for only 300 steps. Through an open
// door, that ends a step or two short of the exit, so it still reports
// room 4, and its check would pass with the door broken.
test("the original alone probe, at 300 steps, can't tell", async ({ page }) => {
  const t = await breakRoomFour(page);
  const s = await t.leave(300);
  expect(s).toMatchObject({ room: 4, ended: "timeout" });
  expect(s.x).toBeGreaterThan(24);
});

// The reach probes say a player can't get to room 12's high shelf except
// by the lift. They measure how high and far the wraith gets, and the
// game's jump is tuned by its gravity. A tuning change that made jumps
// higher should trip them. With gravity 20% weaker, the double jump off
// the resting lift rises to row 10.37, above the shelf (row 10), and
// the lift probe notices. The wall jumps still fall short (x 9.3 of
// 12), so the wall probe passes, as it should.
test("with weaker gravity, room 12's lift probe notices", async ({ page }) => {
  await openRoom(page, 12);
  await page.evaluate(async (source) => {
    const { gc } = await import(`${source}core/config.ts`);
    gc.gravity.y = -0.64;
  }, SOURCE);
  const t = new Kit(page, { assert: false });
  const furthest = await wallClimbProbe(t, 10, 12);
  const highest = await liftJumpProbe(t, 10);
  expect({ furthest: +furthest.toFixed(1), highest: +highest.toFixed(2) }).toEqual({ furthest: 9.3, highest: 10.37 });
  expect(t.results.map((r) => r.ok)).toEqual([true, false]);
});

// Room 14's mistake check: cross the bridge in the first loop, and in the
// next your past self crosses just ahead of you and breaks it. If the
// bridge never fell, the mistake would cost nothing, and the room would
// teach nothing. With bridges that never fall, the check notices: the
// wraith gets across alive, and waits at the shut door.
test("with bridges that never fall, room 14's mistake check notices", async ({ page }) => {
  await openRoom(page, 14);
  await page.evaluate(async (source) => {
    const { BridgeTile } = await import(`${source}map/blocks.ts`);
    BridgeTile.prototype.startFalling = () => {};
  }, SOURCE);
  const t = new Kit(page);
  await t.fresh();
  const go = (await t.st()).frame;
  await t.walkTo(23, 360);
  await t.nextLoop();
  await t.atFrame(go + FOLLOW);
  const s = await t.leave(360);
  // The check requires the wraith to die. Here it lives.
  expect(s).toMatchObject({ dying: false, room: 14 });
  expect(s.x).toBeGreaterThan(22);
});
