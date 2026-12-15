import { Kit } from "./support/kit.ts";
import { expect, LEAD_IN_MS, openRoom, test } from "./support/local-tapestry.ts";

// The original checker waits 700 ms of real time after loading a room,
// and the game runs meanwhile, so each of its room checks starts about
// 42 steps into the first loop. It doesn't mean anything by that, but
// room 12's cautious run depends on it.
//
// In that run, the first loop walks straight to the lift's plate, so in
// the second the past self starts the lift about 42 steps after the
// loop begins. That's the head start the present self has to board it.
// Start the first loop with no lead-in, and the past self is on the
// plate as you jump for the lift, which has already left.
//
// So the check passes on a machine that sets off 700 ms late, and would
// fail on one that didn't. The rebuilt checker passes the same 700 ms
// of game time on purpose (LEAD_IN_MS), and this pins what happens
// without it.

async function cautiousBoarding(page: import("@playwright/test").Page, leadIn: number) {
  await openRoom(page, 12, { leadIn });
  const t = new Kit(page);
  const start = (await t.st()).frame;
  await t.walkTo(12.2);
  await t.frames(360);
  await t.walkTo(15.9);
  await t.stepWhenSawsUp(14);
  await t.nextLoop();
  return { start, boarded: await t.boardLift() };
}

test("room 12's cautious run boards the lift after the usual lead-in", async ({ page }) => {
  const { start, boarded } = await cautiousBoarding(page, LEAD_IN_MS);
  expect(start).toBe(42);
  expect(boarded).toMatchObject({ y: 2, ended: "done" });
});

test("without the lead-in, the lift leaves before room 12's cautious run can board", async ({ page }) => {
  const { start, boarded } = await cautiousBoarding(page, 0);
  expect(start).toBeLessThan(5);
  expect(boarded.y).toBeGreaterThan(2);
});

// Room 11's "the plate stops the saws up in their slots" waits until the
// saws are near the top (within 0.6 of it), then walks onto the plate,
// which takes 12 steps, and requires them stopped no lower than 4.4.
// "Near the top" is true on the way down as well as the way up. If the
// wraith reaches the plate just as the saws start to fall, they've
// dropped below 4.4 by the time it presses.
//
// The saws go round every 95 steps, and when this happens depends on
// when in the loop the check starts. Of each 95 starting frames, four
// fail. The original starts wherever real time puts it. On the machine
// this was written on, running room 11 by itself, that was in the
// window: it failed five runs in a row, with the saws at 4.38 or 4.23,
// which is exactly what starting on frame 26 or 27 gives here. In a full
// run of every check, with the machine busier, it passed. Owned time
// always starts on frame 24, which passes; these pin both sides of the
// window.
for (const [delay, start, saws, ok] of [
  [0, 24, 4.69, true],
  [2, 26, 4.38, false],
  [3, 27, 4.23, false],
  [4, 28, 4.85, true],
] as const) {
  test(`room 11's saw check started on frame ${start} ${ok ? "passes" : "fails"}`, async ({ page }) => {
    await openRoom(page, 11);
    const t = new Kit(page);
    await t.fresh();
    await t.frames(delay);
    expect((await t.st()).frame).toBe(start);
    await t.walkTo(2.9);
    await t.stepWhenSawsUp(5);
    const s = await t.frames(18);
    expect(+Math.min(...s.saws).toFixed(2)).toBe(saws);
    expect(s.saws.every((y) => y >= 4.4)).toBe(ok);
  });
}
