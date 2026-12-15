import { Kit, SETTLED } from "./support/kit.ts";
import { openRoom, test } from "./support/local-tapestry.ts";

// Chapter 2: Echo. Plates and doors; your past selves hold them for you.

test("room 4, One", async ({ page }) => {
  await openRoom(page, 4);
  const t = new Kit(page);
  // The original holds right for 300 steps here, which is a little too
  // short to reach the exit even through an open door (see
  // probes.spec.ts). Holding as long as leave() usually does, and
  // requiring the wraith to have stopped at the door (x 24), makes this
  // a check that can fail.
  let s = await t.leave();
  await t.check("alone, the door stays shut", s.room === 4 && s.x < 24, s);
  await t.fresh();
  await t.walkTo(6.3);
  await t.nextLoop();
  // Stop and watch your first past self for a moment.
  await t.frames(90);
  s = await t.leave();
  await t.check("solved: a past self holds the plate (even after pausing to watch it)", s.room === 5, s);
});

test("room 5, Two", async ({ page }) => {
  await openRoom(page, 5);
  const t = new Kit(page);
  await t.walkTo(6.2);
  await t.nextLoop();
  await t.walkTo(4.3);
  let s = await t.move([
    { hold: "jump", steps: 12 },
    { steps: 4 },
    { hold: "jump", until: "s.y >= 6.3", max: 90 },
    { hold: "left", until: "s.x <= 2.2 && s.y >= 5.9", max: 120 },
    { until: SETTLED, max: 120 },
  ]);
  await t.check("the wall shelf (plate b) is reachable", s.y === 6, s);
  await t.nextLoop();
  await t.frames(90);
  s = await t.leave();
  await t.check("solved: two past selves hold both plates", s.room === 6, s);
});

test("room 6, Timing", async ({ page }) => {
  await openRoom(page, 6);
  const t = new Kit(page);
  await t.walkTo(4.2);
  await t.frames(200);
  await t.walkTo(8);
  await t.nextLoop();
  let s = await t.walkTo(15, 300);
  await t.check("through door 1 while the past self holds the plate", s.x >= 15, s);
  await t.frames(156);
  s = await t.leave();
  await t.check("solved: the past self steps off and door 2 opens", s.room === 7, s);
});

test("room 7, Relay", async ({ page }) => {
  await openRoom(page, 7);
  const t = new Kit(page);
  await t.walkTo(4.2);
  await t.nextLoop();
  await t.frames(24);
  await t.walkTo(16.2);
  await t.nextLoop();
  await t.frames(18);
  const s = await t.leave();
  await t.check("solved in three loops: one past self opens the way for the other", s.room === 8, s);
});

test("room 8, Errands", async ({ page }) => {
  await openRoom(page, 8);
  const t = new Kit(page);
  await t.walkTo(4.2);
  await t.frames(175);
  await t.walkTo(7.2);
  await t.nextLoop();
  let s = await t.walkTo(16, 300);
  await t.check("into the chamber: a held, b free", s.x >= 16, s);
  await t.frames(90);
  s = await t.leave();
  await t.check("solved: one past self holds a, then crosses to b", s.room === 9, s);

  // Cautious: the past self waits 8 s on a before crossing to b.
  await t.reload();
  await t.walkTo(4.2);
  await t.frames(480);
  await t.walkTo(7.2);
  await t.nextLoop();
  await t.walkTo(16, 300);
  const opened = await t.atFrame(8.5 * 60);
  s = await t.leave();
  await t.check("cautious version (past self waits 8 s on a) still gets out", s.room === 9, {
    ...s,
    threadLeftWhenSettingOff: +((13 * 60 - opened.frame) / 60).toFixed(1),
  });
});
