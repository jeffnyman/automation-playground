import { J, Kit, SETTLED, standsOn, steps } from "./support/kit.ts";
import { openRoom, test } from "./support/local-tapestry.ts";
import { liftJumpProbe, wallClimbProbe } from "./support/reach.ts";

// Chapter 3: Timing. Moving things start over with every loop, so you
// and your past selves share their rhythm: ferries, lifts and saws,
// some driven by plates.

test("room 9, Ferry", async ({ page }) => {
  await openRoom(page, 9);
  const t = new Kit(page);
  // Shortcut: from the bank's edge straight to the perch, with full
  // (held) jumps, from two takeoff points and two double jump timings.
  let reached: object | null = null;
  for (const takeoff of [2.6, 3.2]) {
    for (const gap of [400, 550]) {
      const s = await t.move([
        { hold: "right", until: `s.x >= ${takeoff}`, max: 300 },
        { hold: "right jump", steps: J },
        { hold: "right", steps: steps(gap) - J },
        { hold: "right jump", steps: J + 1 },
        { hold: "right", until: standsOn(8, 13.2, 16.9), max: 180 },
      ]);
      if (s.ended === "done") reached = { takeoff, gap, ...s };
      await t.fresh();
    }
  }
  await t.check("the perch is out of reach from the bank, even with full jumps", !reached, reached ?? undefined);
  const board = async () => {
    await t.walkTo(3.0);
    await t.wait("s.ferry <= 4.1", 600);
    return t.walkTo(4.7);
  };
  await board();
  await t.wait("s.x >= 11.0", 540);
  let s = await t.move([
    { hold: "right jump", steps: 7 },
    { hold: "right", steps: 8 },
    { hold: "right jump", steps: 9 },
    { hold: "right", until: "s.x >= 14.3", max: 180 },
    { until: SETTLED, max: 180 },
  ]);
  await t.check("loop 1: from the ferry up onto the perch", s.y === 8, s);
  await t.nextLoop();
  await board();
  await t.wait("s.ferry >= 18.6", 600);
  s = await t.leave();
  await t.check("solved: ride across while the past self holds the plate", s.room === 10, s);
});

test("room 10, Lift", async ({ page }) => {
  await openRoom(page, 10);
  const t = new Kit(page);
  await wallClimbProbe(t, 12, 12);
  await liftJumpProbe(t, 12);
  await t.walkTo(12.2);
  await t.nextLoop();
  await t.boardLift();
  await t.wait("s.y >= 11.9", 600);
  const s = await t.liftToShelf("s.room !== s0.room", 480);
  await t.check("solved: ride the lift a past self drives", s.room === 11, s);
});

test("room 11, Stillness", async ({ page }) => {
  await openRoom(page, 11);
  const t = new Kit(page);
  let s = await t.leave(300);
  await t.check("alone, running the tunnel kills you", s.dying, s);
  await t.fresh();
  await t.walkTo(2.9); // clear of the plate (x 4)
  await t.stepWhenSawsUp(5);
  s = await t.frames(18);
  await t.check("the plate stops the saws up in their slots", s.saws.every((y) => y >= 4.4), s.saws);
  await t.nextLoop();
  await t.frames(72);
  s = await t.leave();
  await t.check("solved: walk the tunnel while a past self holds the saws", s.room === 12, s);
});

test("room 12, Both Hands", async ({ page }) => {
  await openRoom(page, 12);
  const t = new Kit(page);
  await wallClimbProbe(t, 10, 12);
  await liftJumpProbe(t, 10);
  // Two past selves: one stops the saws, one drives the lift.
  await t.walkTo(15.9); // clear of plate b (x 17)
  await t.stepWhenSawsUp(14);
  await t.nextLoop();
  await t.walkTo(12.2);
  await t.nextLoop();
  await t.boardLift();
  await t.wait("s.y >= 9.9", 600);
  let s = await t.liftToShelf("s.room !== s0.room", 480);
  await t.check("solved with two past selves", s.room === 13, s);

  // Cautious, with one past self: hold the lift plate 6 s, then walk to
  // b and wait for the saws.
  await t.reload();
  await t.walkTo(12.2);
  await t.frames(360);
  await t.walkTo(15.9); // clear of plate b (x 17)
  s = await t.stepWhenSawsUp(14);
  const stopped = s.frame;
  await t.check("cautious: the past self stops the saws", s.saws.every((y) => y >= 13.4), s);
  await t.nextLoop();
  s = await t.boardLift();
  await t.check("cautious: on the lift", s.y === 2 && s.x >= 8 && s.x <= 11, s);
  s = await t.wait("s.y >= 9.9", 600);
  await t.check("cautious: the lift reaches the top", s.y >= 9.9, s);
  s = await t.liftToShelf(standsOn(10, 12.5, 31), 240);
  await t.check("cautious: across to the shelf", s.ended === "done", s);
  const setOff = await t.atFrame(stopped + 30);
  s = await t.leave(720);
  await t.check("cautious version with one past self still gets out", s.room === 13, {
    ...s,
    stopped,
    setOffFrame: setOff.frame,
    threadLeftWhenSettingOff: +((18 * 60 - setOff.frame) / 60).toFixed(1),
  });
});

test("room 13, Crossing", async ({ page }) => {
  await openRoom(page, 13);
  const t = new Kit(page);
  const ride = async () => {
    await t.walkTo(6.0);
    await t.wait("s.ferry <= 7.1", 600);
    await t.walkTo(8.6); // to the front of the ferry
    const s = await t.wait("s.ferry >= 18.9", 600);
    return s.dying ? s : t.leave(300);
  };
  let s = await ride();
  await t.check("alone, the ferry carries you into the saws", s.dying, s);
  await t.fresh();
  await t.walkTo(2.9); // clear of the plate (x 4)
  await t.stepWhenSawsUp(7);
  await t.nextLoop();
  s = await ride();
  await t.check("solved: ride through while a past self holds the saws", s.room === 14, s);
});
