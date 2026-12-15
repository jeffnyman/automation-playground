import { Kit } from "./support/kit.ts";
import { openRoom, test } from "./support/local-tapestry.ts";
import { waking } from "./support/waking.ts";

// Chapter 1: movement, then the loop arrives with nothing to solve.

test("room 1, Waking", async ({ page }) => {
  await openRoom(page, 1);
  await waking(new Kit(page));
});

test("room 2, Thread", async ({ page }) => {
  await openRoom(page, 2);
  const t = new Kit(page);
  await t.climbLedge(4.4, 6, 5);
  await t.climbLedge(8.9, 12, 8);
  await t.climbLedge(14.9, 18, 11);
  const s = await t.climbLedge(20.9, 24, 14);
  await t.check("the pillars reach the top before the thread runs out", s.y === 14 && s.echoes === 0, s);
  const out = await t.leave();
  await t.check("solved", out.room === 3, out);
});

test("room 3, Again", async ({ page }) => {
  await openRoom(page, 3);
  const t = new Kit(page);
  await t.walkTo(5);
  await t.move([{ steps: 30 }]);
  await t.walkTo(3);
  const looped = await t.wait("s.echoes >= 1", 720);
  await t.check("time loops back and a past self appears", looped.echoes === 1, looped);
  await t.frames(70);
  await t.climbLedge(4.5, 7, 3);
  await t.climbLedge(10.5, 14, 5);
  const out = await t.leave();
  await t.check("solved: the door fell once time had looped", out.room === 4, out);
});
