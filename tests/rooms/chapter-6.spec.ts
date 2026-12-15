import { J, Kit, SETTLED } from "./support/kit.ts";
import { openRoom, test } from "./support/local-tapestry.ts";
import { wallClimbProbe } from "./support/reach.ts";

// Chapter 6: Release. Gentle rooms with long threads, while the loom
// holds fewer and fewer past selves, and then the last room, where the
// past selves of every room come home.

test("room 26, Loosening", async ({ page }) => {
  await openRoom(page, 26);
  const t = new Kit(page);
  // Through door 1 and up onto the near bank (two tiles up), to x `to` on it.
  const toBank = (to: number) =>
    t.move([
      { hold: "right", until: "s.x >= 7.9", max: 200 },
      { hold: "right jump", steps: J },
      { hold: "right", until: `s.x >= ${to}`, max: 120 },
      { until: SETTLED, max: 120 },
    ]);
  // From the bank's edge, wait for the ferry, ride it over, and walk on to x `to`.
  const cross = async (to: number) => {
    await t.wait("s.ferry !== null && s.ferry <= 13.05", 900);
    await t.walkTo(14.3);
    await t.wait("s.ferry >= 19.95", 600);
    return t.walkTo(to, 300);
  };
  let s = await t.st();
  await t.check("the loom holds three: three pegs", s.keep === 3, s);
  // The pit is too far to jump, from the near bank's edge.
  await t.walkTo(4.6);
  await t.nextLoop();
  await toBank(11.8);
  s = await t.move([
    { hold: "right jump", steps: J },
    { hold: "right", steps: 4 },
    { hold: "right jump", steps: J },
    { hold: "right", until: "s.x >= 23 || s.dying", max: 200 },
  ]);
  await t.check("the spike pit is too wide to jump", s.dying, s);
  await t.fresh();
  await t.walkTo(4.6);
  await t.nextLoop();
  s = await toBank(9.4);
  await t.check("a second past self holds plate c on the near bank", s.y === 3 && s.x >= 9.2, s);
  await t.nextLoop();
  await toBank(11.9);
  s = await cross(25.6);
  await t.check("a third rides the ferry over and holds plate b", s.x >= 25.6 && s.y === 3, s);
  await t.nextLoop();
  await toBank(11.9);
  s = await cross(26.5);
  const left = +((20 * 60 - s.frame) / 60).toFixed(1);
  await t.check("you ride across with time to spare", s.x >= 26.5, { ...s, threadLeftWhenSettingOff: left });
  s = await t.leave();
  await t.check("solved: three past selves, one job each", s.room === 27, s);
});

test("room 27, Two Left", async ({ page }) => {
  await openRoom(page, 27);
  const t = new Kit(page);
  // The lift starts at the top and rests at the bottom from about frame 200 to 260: board it then, ride up,
  // and walk along the shelf to x `to`.
  const rideUp = async (to: number) => {
    await t.atFrame(205);
    await t.boardLift();
    await t.wait("s.y >= 11.9", 400);
    return t.liftToShelf(`s.x >= ${to}`, 300);
  };
  let s = await t.st();
  await t.check("the loom holds two: two pegs", s.keep === 2, s);
  await wallClimbProbe(t, 12, 12);
  s = await rideUp(22.6);
  await t.check("the lift (running by itself) carries you up to the heavy plate", s.y === 12 && s.x >= 22.6, s);
  await t.nextLoop();
  s = await rideUp(23.8);
  s = await t.frames(20);
  await t.check("two on the heavy plate: the exit door opens", s.gates[0] === 1, s);
  await t.nextLoop();
  s = await rideUp(25.5);
  const left = +((20 * 60 - s.frame) / 60).toFixed(1);
  await t.check("you reach the open door with time to spare", s.gates[0] === 1, { ...s, threadLeftWhenSettingOff: left });
  s = await t.leave();
  await t.check("solved: two past selves, as many as the loom holds", s.room === 28, s);
});

test("room 28, Last Echo", async ({ page }) => {
  await openRoom(page, 28);
  const t = new Kit(page);
  let s = await t.st();
  await t.check("the loom holds one: one peg", s.keep === 1, s);
  s = await t.leave(400);
  await t.check("alone, the door at the far end stays shut", s.room === 28 && s.gates[0] === 0, s);
  await t.fresh();
  await t.walkTo(3.9);
  await t.nextLoop();
  // Over the low step (x 14–18) and on to the door.
  await t.move([
    { hold: "right", until: "s.x >= 12.6", max: 200 },
    { hold: "right jump", steps: J },
    { hold: "right", until: "s.x >= 19", max: 120 },
  ]);
  s = await t.walkTo(27.5, 400);
  const left = +((20 * 60 - s.frame) / 60).toFixed(1);
  await t.check("one past self holds the plate: the door opens", s.gates[0] === 1, { ...s, threadLeftWhenSettingOff: left });
  s = await t.leave();
  await t.check("solved: the last time you need your past", s.room === 29, s);
  const h = await t.homecoming();
  await t.check("in the last room, the past self you just left stands where it held the plate", h.recorded === 1, h);
});

test("room 29, Release", async ({ page }) => {
  await openRoom(page, 29);
  const t = new Kit(page);
  let s = await t.move([{ steps: 150 }]);
  let h = await t.homecoming();
  await t.check("no thread: time doesn't run, and no past selves of its own", s.frame === 0 && s.echoes === 0, s);
  await t.check("standing still at the start, no one comes yet", h.waiting > 20 && h.coming === 0 && h.home === 0, h);
  await t.move([{ hold: "right", until: "s.x >= 9", max: 300 }]);
  h = await t.homecoming();
  await t.check("walking on, the earliest rooms' past selves come first", h.coming + h.home > 0 && h.waiting > 0, h);
  // The original also reports how long this walk took in real time
  // (walkMs). With time owned, that only measures the machine, so it's
  // left out.
  s = await t.move([
    { hold: "right", until: "s.x >= 12.6", max: 300 },
    { hold: "right jump", steps: J },
    { hold: "right", until: "s.x >= 29.4", max: 400 },
  ]);
  h = await t.homecoming();
  await t.check("by the exit, every past self has appeared and is on its way or home", h.waiting === 0 && h.home > 0, h);
  await t.move([{ steps: 200 }]);
  h = await t.homecoming();
  await t.check("a moment later, all of them are home", h.waiting === 0 && h.coming === 0, h);
  s = await t.leave();
  await t.check("the exit opens the ending", s.room === 30, s);
});
