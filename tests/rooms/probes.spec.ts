import { Kit } from "./support/kit.ts";
import { DEV_URL, expect, openRoom, test } from "./support/local-tapestry.ts";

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
  }, new URL("src/", DEV_URL).pathname);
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
