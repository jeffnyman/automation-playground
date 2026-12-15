import { J, Kit, SETTLED } from "./support/kit.ts";
import { openRoom, test } from "./support/local-tapestry.ts";
import { liftJumpProbe, wallClimbProbe } from "./support/reach.ts";

// Chapter 5: Many. More past selves at once, and longer chains of help:
// heavy plates that need two, switches that each crossing flips, and a
// loom that holds only one thread.

test("room 20, Weight", async ({ page }) => {
  await openRoom(page, 20);
  const t = new Kit(page);
  let s = await t.leave(300);
  await t.check("alone, the door stays shut", s.room === 20, s);
  await t.fresh();
  await t.walkTo(7);
  let alone = await t.frames(20);
  await t.check("alone on the heavy plate, it doesn't hold: the door stays shut", alone.gates[0] === 0, alone);
  await t.nextLoop();
  await t.walkTo(7.4);
  s = await t.frames(20);
  await t.check("you and your past self on it together: it holds, the door opens", s.gates[0] === 1, s);
  s = await t.leave(300);
  await t.check("step off and it lets go: the door shuts before you reach it", s.room === 20 && !s.dying, s);
  await t.fresh();
  await t.walkTo(7);
  await t.nextLoop();
  await t.walkTo(7.4);
  await t.nextLoop();
  s = await t.leave();
  await t.check("solved: two past selves hold it while you leave", s.room === 21, s);
});

test("room 21, Three", async ({ page }) => {
  await openRoom(page, 21);
  const t = new Kit(page);
  // Up onto the wall shelf (the heavy plate): from just right of it, jump, then drift left onto it.
  const shelf = async () => {
    await t.walkTo(5.6);
    return t.move([
      { hold: "jump", steps: 12 },
      { steps: 4 },
      { hold: "jump", until: "s.y >= 6.3", max: 90 },
      { hold: "left", until: "s.x <= 2.4 && s.y >= 5.9", max: 120 },
      { until: SETTLED, max: 120 },
    ]);
  };
  let s = await shelf();
  await t.check("the wall shelf (the heavy plate) is reachable", s.y === 6, s);
  await t.nextLoop();
  s = await t.walkTo(14, 240);
  await t.check("one past self on the heavy plate isn't enough: door 1 stays shut", s.x < 12 && s.gates[0] === 0, s);
  await t.fresh();
  await shelf();
  await t.nextLoop();
  s = await shelf();
  s = await t.frames(20);
  await t.check("two on the shelf: door 1 opens", s.gates[0] === 1, s);
  await t.nextLoop();
  s = await t.walkTo(16.6);
  await t.check("a third past self goes through door 1 to plate b", s.x >= 16.6, s);
  await t.nextLoop();
  s = await t.leave();
  await t.check("solved: three past selves at once", s.room === 22, s);
});

test("room 22, Switch", async ({ page }) => {
  await openRoom(page, 22);
  const t = new Kit(page);
  let s = await t.walkTo(9);
  await t.check("walking over the switch flips it on", s.switches[0] === true, s);
  s = await t.walkTo(5);
  await t.check("walking back over it flips it off again", s.switches[0] === false, s);
  s = await t.leave(300);
  await t.check("alone, door 1 stays shut", s.room === 22, s);
  await t.fresh();
  await t.walkTo(10.6);
  await t.nextLoop();
  s = await t.walkTo(9);
  await t.check("your past self flips it on, and walking over it yourself flips it back off", s.switches[0] === false, s);
  s = await t.leave(300);
  await t.check("...so the exit stays shut", s.room === 22, s);
  await t.fresh();
  await t.walkTo(10.6);
  await t.nextLoop();
  s = await t.walkTo(4.6);
  s = await t.move([{ hold: "right jump", steps: J }, { hold: "right", until: "s.x >= 9 && s.stillFor === 0", max: 120 }]);
  await t.check("jumping over the switch leaves it as it is (on)", s.switches[0] === true && s.x >= 9, s);
  s = await t.leave();
  await t.check("solved", s.room === 23, s);
});

test("room 23, Even", async ({ page }) => {
  await openRoom(page, 23);
  const t = new Kit(page);
  await t.walkTo(6.4);
  let s = await t.move([{ hold: "right jump", until: "s.x >= 11", max: 200 }]);
  await t.check("the switch is in a low tunnel: even jumping inside it, you can't clear it", s.switches[0] === true && s.x >= 11, s);
  await t.fresh();
  await t.walkTo(14.6);
  await t.nextLoop();
  s = await t.leave(300);
  await t.check("you and one past self through the tunnel: two crossings, the switch is off and the exit shut", s.room === 23 && s.switches[0] === false, s);
  await t.fresh();
  await t.walkTo(14.6);
  await t.nextLoop();
  await t.walkTo(12.4);
  await t.nextLoop();
  s = await t.leave();
  await t.check("solved: a third body through the tunnel makes it odd, and the switch stays on", s.room === 24, s);
});

test("room 24, One Thread", async ({ page }) => {
  await openRoom(page, 24);
  const t = new Kit(page);
  let s = await t.st();
  await t.check("the loom holds one: one peg", s.keep === 1, s);
  await t.walkTo(10.4);
  s = await t.move([
    { hold: "right", until: "s.x >= 11", max: 60 },
    { hold: "right jump", steps: J },
    { hold: "right", steps: 2 },
    { hold: "right jump", steps: J },
    { hold: "right", until: "s.x >= 23", max: 200 },
  ]);
  await t.check("the spikes are too long to jump, even with the double jump", s.dying, s);
  await t.fresh();
  await t.walkTo(9.6);
  await t.nextLoop();
  await t.walkTo(1.6);
  await t.nextLoop();
  s = await t.walkTo(10.8);
  s = await t.frames(60);
  await t.check("one past self on each plate: the first unravels, so the spikes stay up", s.echoes === 1 && s.gates[0] === 0, s);
  await t.fresh();
  await t.walkTo(9.6);
  await t.frames(180);
  await t.walkTo(1.6);
  await t.nextLoop();
  await t.walkTo(11);
  await t.wait("s.gates[0] === 1", 400);
  s = await t.walkTo(23.5, 300);
  await t.check("your past self holds a: you cross the spikes", s.x >= 23.5 && !s.dying, s);
  s = await t.wait("s.gates[1] === 1", 400);
  const left = +((12 * 60 - s.frame) / 60).toFixed(1);
  await t.check("then it walks back to b, and the exit door opens", s.gates[1] === 1, { ...s, threadLeftWhenSettingOff: left });
  s = await t.leave();
  await t.check("solved: one past self, two jobs in order", s.room === 25, s);
});

test("room 25, Many", async ({ page }) => {
  await openRoom(page, 25);
  const t = new Kit(page);
  // From the start (x 3): onto the resting lift (x 8–12, one tile up).
  const board = () =>
    t.move([
      { hold: "right", until: "s.x >= 6", max: 120 },
      { hold: "right jump", steps: J },
      { hold: "right", until: "s.x >= 8.4", max: 60 },
      { until: SETTLED, max: 120 },
    ]);
  // Over the lift and on through the tunnel, to x `to`.
  const go = (to: number) =>
    t.move([
      { hold: "right", until: "s.x >= 6", max: 120 },
      { hold: "right jump", steps: J },
      { hold: "right", until: `s.x >= ${to}`, max: 400 },
    ]);
  let s = await board();
  await t.check("the lift can be boarded from the start", s.y === 2 && s.x >= 8, s);
  await t.restart(300);
  await wallClimbProbe(t, 12, 12);
  await liftJumpProbe(t, 12, board);
  await go(23.6);
  s = await t.frames(30);
  await t.nextLoop();
  await go(24.6);
  await t.nextLoop();
  await board();
  s = await t.wait("s.y >= 11.9", 700);
  await t.check("two past selves on the heavy plate run the lift", s.y >= 11.9, s);
  s = await t.liftToShelf("s.x >= 25.5 || s.room !== s0.room", 300);
  s = await t.frames(30);
  await t.check("but they both crossed the switch: it's off, and the door on the shelf is shut", s.switches[0] === false && s.room === 25 && s.x < 26, s);
  await t.fresh();
  await go(23.6);
  await t.nextLoop();
  await go(24.6);
  await t.nextLoop();
  s = await go(20);
  await t.check("a third past self walks through the tunnel and stays", s.x >= 20 && s.switches[0] === true, s);
  await t.nextLoop();
  await board();
  s = await t.wait("s.y >= 11.9", 700);
  const left = +((18 * 60 - s.frame) / 60).toFixed(1);
  await t.check("the lift reaches the shelf in good time", s.y >= 11.9, { ...s, threadLeftWhenSettingOff: left });
  s = await t.liftToShelf("s.room !== s0.room", 480);
  await t.check("solved: two past selves hold the heavy plate, a third leaves the switch on, you ride the lift", s.room === 26, s);
});
