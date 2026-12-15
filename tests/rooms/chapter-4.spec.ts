import { FOLLOW, J, Kit } from "./support/kit.ts";
import { openRoom, test } from "./support/local-tapestry.ts";

// Chapter 4: Consequence. Past selves break bridges and take sparks too,
// so the question becomes what your past self must *not* do. These
// rooms have a third kind of check: the mistake, played on purpose, must
// really cost you the room. A mistake that a lucky player could get away
// with isn't a lesson.

test("room 14, Crumble", async ({ page }) => {
  await openRoom(page, 14);
  const t = new Kit(page);
  const go = (await t.st()).frame;
  await t.walkTo(23, 360);
  await t.nextLoop();
  await t.atFrame(go + FOLLOW);
  let s = await t.leave(360);
  await t.check("mistake: cross first, and next loop your past self breaks the bridge ahead of you", s.dying, s);
  await t.fresh();
  await t.walkTo(4.2);
  await t.nextLoop();
  s = await t.leave();
  await t.check("solved: hold the plate, then cross", s.room === 15, s);
});

test("room 15, Spark", async ({ page }) => {
  await openRoom(page, 15);
  const t = new Kit(page);
  const go = (await t.st()).frame;
  await t.walkTo(11);
  let s = await t.sparkClimb(1, 14, 10);
  await t.check("the spark climb reaches the ledge", s.y === 10, s);
  await t.nextLoop();
  await t.atFrame(go + FOLLOW);
  await t.walkTo(11);
  s = await t.sparkClimb(1, 14, 10);
  await t.check("mistake: climb first, and next loop your past self takes the spark", s.y !== 10, s);
  await t.check("the ledge is out of reach without the spark", s.y !== 10, s);
  await t.fresh();
  await t.walkTo(6.2);
  await t.nextLoop();
  await t.walkTo(11);
  await t.sparkClimb(1, 14, 10);
  s = await t.leave();
  await t.check("solved: hold the plate, then climb", s.room === 16, s);
});

test("room 16, After You", async ({ page }) => {
  await openRoom(page, 16);
  const t = new Kit(page);
  const go = (await t.st()).frame;
  await t.walkTo(23.2);
  await t.nextLoop();
  await t.atFrame(go + FOLLOW);
  let s = await t.leave(360);
  await t.check("mistake: a past self who crossed straight away breaks the bridge ahead of you", s.dying, s);
  await t.fresh();
  await t.frames(240);
  await t.walkTo(23.2);
  const arrived = (await t.st()).frame;
  await t.nextLoop();
  s = await t.walkTo(25.6);
  await t.check("you cross first, ahead of the past self", s.y === 5 && s.x > 25, s);
  await t.atFrame(arrived + 20);
  s = await t.leave(360);
  await t.check("solved: the past self crosses late and holds the plate", s.room === 17, s);
});

test("room 17, Patience", async ({ page }) => {
  await openRoom(page, 17);
  const t = new Kit(page);
  const go = (await t.st()).frame;
  await t.walkTo(11);
  let s = await t.sparkClimb(1, 14, 10);
  await t.check("the spark climb reaches the exit ledge", s.y === 10 && s.x > 20, s);
  await t.nextLoop();
  await t.atFrame(go + FOLLOW);
  await t.walkTo(11);
  s = await t.sparkClimb(1, 14, 10);
  await t.check("mistake: a past self who took the spark first leaves none for you", s.y !== 10, s);
  await t.fresh();
  await t.frames(240);
  await t.walkTo(24);
  s = await t.sparkClimb(-1, 20.5, 10);
  await t.walkTo(11.6);
  const onPlate = (await t.st()).frame;
  await t.check("loop 1: a late climb to the perch and its plate", s.y === 10 && s.x < 14, s);
  await t.nextLoop();
  await t.walkTo(11);
  s = await t.sparkClimb(1, 14, 10);
  await t.check("loop 2: an early climb to the exit ledge", s.y === 10 && s.x > 20, s);
  await t.walkTo(24.5);
  await t.atFrame(onPlate + 20);
  s = await t.leave(360);
  await t.check("solved", s.room === 18, s);
});

test("room 18, Last Step", async ({ page }) => {
  await openRoom(page, 18);
  const t = new Kit(page);
  const go = (await t.st()).frame;
  await t.walkTo(17.2);
  await t.nextLoop();
  await t.atFrame(go + FOLLOW);
  let s = await t.leave(300);
  await t.check("mistake: crossing behind a past self who crossed first", s.dying, s);
  await t.fresh();
  await t.frames(240);
  await t.walkTo(17.2);
  const onPlate = (await t.st()).frame;
  await t.nextLoop();
  await t.walkTo(16.2);
  s = await t.sparkClimb(1, 19, 14);
  await t.check("cross first, then the spark climb to the exit ledge", s.y === 14, s);
  await t.walkTo(27);
  await t.atFrame(onPlate + 20);
  s = await t.leave(360);
  await t.check("solved", s.room === 19, s);
  // The woven row keeps only the attempt that solved the room, and each
  // death as a knot.
  const row = await t.row(17);
  await t.check(
    "the tapestry row for this room is the two loops that solved it, and the mistake is a knot",
    row?.passes === 2 && row.knots >= 1,
    row,
  );
});

test("room 19, Footing", async ({ page }) => {
  await openRoom(page, 19);
  const t = new Kit(page);
  // From the start (x 5): right through door 1 onto the bridge, over the
  // gap (x 13 to 14), to x `to`.
  const cross = (to: number, max = 300) =>
    t.move([
      { hold: "right", until: "s.x >= 11.4 || s.dying", max: 200 },
      { hold: "right jump", steps: J },
      { hold: "right", until: `s.x >= ${to} || s.dying`, max },
    ]);
  // Back onto the plate (x 2 to 4) at loop frame `f`.
  const plateAt = async (f: number) => {
    await t.atFrame(f);
    return t.walkTo(2.9);
  };
  let s = await cross(20.5);
  await t.frames(40);
  s = await t.st();
  await t.check("alone, door 2 is shut, and waiting at it the bridge falls from under you", s.dying, s);
  await t.fresh();
  await plateAt(1);
  s = await t.frames(20);
  await t.check("step on the plate yourself: door 1 shuts", s.gates[0] === 0 && s.gates[1] === 1, s);
  await t.fresh();
  await plateAt(240);
  await t.nextLoop();
  s = await cross(25, 300);
  await t.check("a past self that steps on too late: you reach door 2 early, and fall", s.dying && s.x < 21, s);
  await t.fresh();
  // A loop standing still at the start first, so the next begins exactly
  // when the driver is ready.
  await t.nextLoop();
  await t.walkTo(2.9);
  await t.nextLoop();
  s = await cross(25);
  await t.check("a past self that steps straight back on: door 1 shuts before you reach it", s.x < 8.5 && !s.dying, s);
  await t.fresh();
  await plateAt(75);
  await t.nextLoop();
  s = await cross(26.6);
  await t.check(
    "a past self that steps on once you're through door 1: door 2 opens as you reach it, and you're across",
    s.x >= 26.6 && s.y === 3 && !s.dying,
    s,
  );
  s = await t.leave();
  await t.check("solved: keep moving", s.room === 20, s);
});
