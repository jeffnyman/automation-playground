import { J, Kit, SETTLED } from "./support/kit.ts";
import { DEV_URL, openRoom, test } from "./support/local-tapestry.ts";

// The gems. Most rooms hide one, placed so that the obvious way through
// the room doesn't take it, and taking it asks for something more: a
// double jump at the right moment, or a past self who waits a little
// before doing its job. Each gem's checks say that the obvious route
// passes it by, that the intended way takes it, and that leaving the
// room with it weaves a bead into the room's row of the tapestry.

// How many beads room `n` (1-based) has in the journey so far.
const beads = (t: Kit, n: number) =>
  t.page.evaluate(
    async ([source, n]) => {
      const { journey } = await import(`${source}weave/journey.ts`);
      return journey.threads().find((x: any) => x.room === n - 1)?.marks.filter((m: any) => m.kind === "gem").length ?? 0;
    },
    [new URL("src/", DEV_URL).pathname, n] as const,
  );

// Leaves room `n`, already heading for the exit, and checks its gem was
// woven in as a bead.
async function leaveWithGem(t: Kit, n: number, what: string) {
  const s = await t.leave();
  const b = await beads(t, n);
  await t.check(`${what}, and leaving with it weaves a bead into the room's row`, s.room === n + 1 && b === 1, { ...s, beads: b });
}

test("the gem in room 1", async ({ page }) => {
  await openRoom(page, 1);
  const t = new Kit(page);
  await t.climbLedge(6.5, 8, 2);
  await t.climbLedge(12.6, 14, 4);
  let s = await t.climbLedge(16.9, 21, 8);
  await t.check("the climb up the steps passes under the gem", s.y === 8 && s.gem === "there", s);
  await t.restart(400);
  await t.climbLedge(6.5, 8, 2);
  await t.climbLedge(12.6, 14, 4);
  await t.walkTo(14.9);
  await t.move([{ until: SETTLED, max: 60 }]);
  s = await t.move([{ hold: "jump", steps: J }, { until: SETTLED, max: 120 }]);
  await t.check("a plain jump from the middle block falls short of it", s.gem === "there", s);
  s = await t.move([{ hold: "jump", steps: J }, { steps: 8 }, { hold: "jump", steps: J }, { until: SETTLED, max: 160 }]);
  await t.check("the double jump takes it", s.gem === "you" && s.y === 4, s);
  await t.climbLedge(16.9, 21, 8);
  await leaveWithGem(t, 1, "you climb on with it");
});

test("the gem in room 2", async ({ page }) => {
  await openRoom(page, 2);
  const t = new Kit(page);
  await t.climbLedge(4.4, 6, 5);
  await t.climbLedge(8.9, 12, 8);
  await t.climbLedge(14.9, 18, 11);
  let s = await t.climbLedge(20.9, 24, 14);
  await t.check("the climb up the pillars passes under the gem", s.y === 14 && s.gem === "there", s);
  await t.restart(400);
  await t.climbLedge(4.4, 6, 5);
  await t.climbLedge(8.9, 12, 8);
  await t.walkTo(14.6);
  s = await t.move([
    { hold: "jump", steps: J },
    { steps: 8 },
    { hold: "jump", steps: J },
    { hold: "right", steps: 25 },
    { hold: "right", until: `(s.y === 11 && ${SETTLED}) || s.y < 8`, max: 200 },
  ]);
  await t.check("a full double jump straight up from the edge of the second pillar takes it, drifting right onto the third", s.gem === "you" && s.y === 11, s);
  await t.climbLedge(20.9, 24, 14);
  await leaveWithGem(t, 2, "you keep it to the top");
});

test("the gem in room 3", async ({ page }) => {
  await openRoom(page, 3);
  const t = new Kit(page);
  const over = async () => {
    await t.climbLedge(4.5, 7, 3);
    return t.climbLedge(10.5, 14, 5);
  };
  await t.restart(300);
  let s = await over();
  await t.check("in your first loop, walking over the steps takes it (but the door is still shut)", s.gem === "you", s);
  await t.nextLoop();
  await t.move([{ steps: 60 }]);
  s = await over();
  await t.check("...so in the next loop your past self gets there first, and takes it", s.gem === "past", s);
  await t.fresh();
  await t.nextLoop();
  s = await over();
  await t.check("a first loop spent elsewhere: you take it", s.gem === "you", s);
  await leaveWithGem(t, 3, "the door has fallen");
});

test("the gem in room 4", async ({ page }) => {
  await openRoom(page, 4);
  const t = new Kit(page);
  await t.walkTo(6.6);
  await t.nextLoop();
  await t.move([{ steps: 60 }]);
  let s = await t.walkTo(22, 300);
  await t.check("a past self that goes straight to the plate takes the gem first", s.gem === "past", s);
  await t.fresh();
  await t.atFrame(100);
  await t.walkTo(6.6);
  await t.nextLoop();
  s = await t.walkTo(9);
  await t.check("a past self that waits a little: you take the gem on the way past", s.gem === "you", s);
  await t.walkTo(22, 300);
  await t.wait("s.gates[0] === 1", 300);
  await leaveWithGem(t, 4, "it still steps on in time to open the door");
});

test("the gem in room 5", async ({ page }) => {
  await openRoom(page, 5);
  const t = new Kit(page);
  const toShelf = () =>
    t.move([
      { hold: "jump", steps: 12 },
      { steps: 4 },
      { hold: "jump", until: "s.y >= 6.3", max: 90 },
      { hold: "left", until: "s.x <= 2.2 && s.y >= 5.9", max: 120 },
      { until: SETTLED, max: 120 },
    ]);
  let best = 0;
  for (const gap of [10, 16, 22, 30]) {
    await t.walkTo(5);
    const s = await t.move(
      [{ hold: "jump", steps: J }, { steps: gap - J }, { hold: "jump", steps: J }, { until: SETTLED, max: 240 }],
      { watch: "s.y" },
    );
    best = Math.max(best, s.peak!);
  }
  let s = await t.st();
  await t.check(`from the floor, a double jump can't reach it (feet reach row ${best.toFixed(2)})`, s.gem === "there", s);
  await t.restart(400);
  await t.walkTo(6.2);
  await t.nextLoop();
  await t.walkTo(4.3);
  await toShelf();
  await t.nextLoop();
  await t.walkTo(4.3);
  await toShelf();
  s = await t.move([{ hold: "right", until: "s.x >= 2.6", max: 40 }, { hold: "right jump", steps: J }, { hold: "right", until: `s.y <= 1.02 && ${SETTLED}`, max: 160 }]);
  await t.check("with both plates held by past selves: up onto the shelf, and a hop off it to the right takes it", s.gem === "you", s);
  s = await t.walkTo(24, 300);
  await t.check(`and you still cross the spikes in time (${((8 * 60 - s.frame) / 60).toFixed(1)} s of thread left at the door)`, s.x >= 24 && !s.dying && s.gem === "you", s);
  await leaveWithGem(t, 5, "out through the door");
});

test("the gem in room 6", async ({ page }) => {
  await openRoom(page, 6);
  const t = new Kit(page);
  await t.restart(300);
  await t.walkTo(4.2);
  await t.frames(200);
  await t.walkTo(8);
  await t.nextLoop();
  await t.move([{ steps: 60 }]);
  let s = await t.walkTo(5);
  await t.check("a past self that goes straight to the plate takes the gem first", s.gem === "past", s);
  await t.fresh();
  await t.atFrame(50);
  await t.walkTo(4.2);
  await t.frames(200);
  await t.walkTo(8);
  await t.nextLoop();
  s = await t.walkTo(5);
  await t.check("a past self that waits a moment: you take it on the way", s.gem === "you", s);
  s = await t.walkTo(15, 300);
  await t.check("and it still holds the plate in time for door 1", s.x >= 15, s);
  await t.wait("s.gates[1] === 1", 400);
  await leaveWithGem(t, 6, "then it steps off and door 2 opens");
});

test("the gem in room 7", async ({ page }) => {
  await openRoom(page, 7);
  const t = new Kit(page);
  await t.restart(300);
  await t.walkTo(4.2);
  await t.nextLoop();
  await t.walkTo(16.2);
  await t.nextLoop();
  await t.move([{ steps: 60 }]);
  let s = await t.walkTo(13.5, 300);
  await t.check("a second past self that sets off at once takes it on its walk to plate b", s.gem === "past", s);
  await t.fresh();
  await t.walkTo(4.2);
  await t.nextLoop();
  await t.atFrame(90);
  await t.walkTo(16.2);
  await t.nextLoop();
  s = await t.walkTo(13.5, 300);
  await t.check("a second past self that sets off late: you're through door 1 first, and take it", s.gem === "you", s);
  await t.wait("s.gates[1] === 1", 400);
  await leaveWithGem(t, 7, "it still reaches plate b");
});

test("the gem in room 8", async ({ page }) => {
  await openRoom(page, 8);
  const t = new Kit(page);
  await t.walkTo(4.2);
  await t.frames(175);
  await t.walkTo(7.2);
  await t.nextLoop();
  let s = await t.walkTo(17.5, 300);
  s = await t.move([{ until: SETTLED, max: 60 }]);
  await t.check("walking into the waiting chamber passes under it", s.gem === "there", s);
  s = await t.move([{ hold: "jump", steps: J }, { until: SETTLED, max: 120 }]);
  await t.check("a plain jump falls short of it", s.gem === "there", s);
  s = await t.move([{ hold: "jump", steps: J }, { steps: 8 }, { hold: "jump", steps: J }, { until: SETTLED, max: 160 }]);
  await t.check("a double jump while you wait takes it", s.gem === "you", s);
  await t.wait("s.gates[2] === 1", 400);
  await leaveWithGem(t, 8, "then the last door opens");
});

test("the gem in room 9", async ({ page }) => {
  await openRoom(page, 9);
  const t = new Kit(page);
  const board = async () => {
    await t.walkTo(3.0);
    await t.wait("s.ferry <= 4.1", 600);
    return t.walkTo(4.7);
  };
  const toPerch = async () => {
    await t.wait("s.x >= 11.0", 540);
    return t.move([
      { hold: "right jump", steps: 7 },
      { hold: "right", steps: 8 },
      { hold: "right jump", steps: 9 },
      { hold: "right", until: "s.x >= 14.3", max: 180 },
      { until: SETTLED, max: 180 },
    ]);
  };
  // From the ferry, as it passes the perch: a double jump can't reach it.
  await board();
  await t.wait("s.x >= 12.5", 540);
  let s = await t.move([{ hold: "jump", steps: J }, { steps: 8 }, { hold: "jump", steps: J }, { until: "s.vy === 0 && s.y <= 3.02 || s.dying", max: 200 }]);
  await t.check("from the ferry, a double jump can't reach it", s.gem === "there", s);
  await t.fresh();
  await board();
  await toPerch();
  await t.nextLoop();
  await board();
  s = await toPerch();
  await t.check("in your final loop, up onto the perch after your past self", s.y === 8, s);
  s = await t.move([{ hold: "jump", steps: J }, { until: SETTLED, max: 120 }]);
  await t.check("a jump from the perch takes it", s.gem === "you" && s.y === 8, s);
  s = await t.move([
    { hold: "right", until: "s.x >= 16.4", max: 60 },
    { hold: "right jump", steps: J },
    { hold: "right", steps: 10 },
    { hold: "right jump", steps: J },
    { hold: "right", until: "(s.y === 3 && s.x >= 22) || s.dying", max: 200 },
  ]);
  await t.check(`then a leap from the perch to the far bank (${((16 * 60 - s.frame) / 60).toFixed(1)} s of thread left)`, s.y === 3 && s.x >= 22 && !s.dying, s);
  await leaveWithGem(t, 9, "out through the door your past self holds open");
});

test("the gem in room 10", async ({ page }) => {
  await openRoom(page, 10);
  const t = new Kit(page);
  let best = 0;
  for (const gap of [10, 16, 22, 30]) {
    await t.walkTo(6.2);
    const s = await t.move(
      [{ hold: "jump", steps: J }, { steps: gap - J }, { hold: "jump", steps: J }, { until: SETTLED, max: 240 }],
      { watch: "s.y" },
    );
    best = Math.max(best, s.peak!);
  }
  let s = await t.st();
  await t.check(`from the floor, a double jump can't reach it (feet reach row ${best.toFixed(2)})`, s.gem === "there", s);
  for (const gap of [6, 12, 20]) {
    await t.restart(300);
    await t.boardLift();
    s = await t.move([
      { hold: "left", until: "s.x <= 8.2", max: 60 },
      { hold: "left jump", steps: J },
      { hold: "left", steps: gap },
      { hold: "left jump", steps: J },
      { hold: "left", until: SETTLED, max: 200 },
    ]);
    if (s.gem !== "there") break;
  }
  await t.check("alone, leaping off the lift at rest can't reach it", s.gem === "there", s);
  await t.restart(400);
  await t.atFrame(60);
  await t.walkTo(12.6);
  await t.nextLoop();
  await t.boardLift();
  await t.move([{ hold: "left", until: "s.x <= 8.2", max: 60 }]);
  await t.wait("s.y >= 10.5", 600);
  s = await t.move([
    { hold: "left jump", steps: J },
    { hold: "right", until: "s.x >= 12.4 || s.y < 11", max: 200 },
    { until: SETTLED, max: 120 },
  ]);
  const left = +((16 * 60 - s.frame) / 60).toFixed(1);
  await t.check("as your past self's lift nears the top, a hop off its left edge takes it and curls back onto the shelf", s.gem === "you" && s.y === 12 && s.x >= 12.4, { ...s, threadLeft: left });
  await leaveWithGem(t, 10, "you walk on to the exit");
});

test("the gem in room 12", async ({ page }) => {
  await openRoom(page, 12);
  const t = new Kit(page);
  await t.walkTo(15.9); // clear of plate b (x 17)
  await t.stepWhenSawsUp(14);
  await t.nextLoop();
  await t.walkTo(12.2);
  await t.nextLoop();
  await t.boardLift();
  let s = await t.wait("s.y >= 9.9", 600);
  await t.check("riding the lift up passes under it", s.gem === "there", s);
  s = await t.move([{ hold: "jump", steps: J }, { steps: 8 }, { hold: "jump", steps: J }, { until: SETTLED, max: 160 }]);
  await t.check("a double jump from the top of the lift takes it", s.gem === "you", s);
  await t.wait("s.y >= 9.9", 600);
  s = await t.liftToShelf("s.room !== s0.room", 600);
  const b = await beads(t, 12);
  await t.check("then along the shelf and out, and leaving with it weaves a bead into the room's row", s.room === 13 && b === 1, { ...s, beads: b });
});

test("the gem in room 14", async ({ page }) => {
  await openRoom(page, 14);
  const t = new Kit(page);
  await t.walkTo(4.2);
  await t.nextLoop();
  let s = await t.walkTo(23, 360);
  await t.check("walking across the bridge passes over it", s.gem === "there" && !s.dying, s);
  await t.fresh();
  await t.walkTo(4.2);
  await t.nextLoop();
  await t.walkTo(11.2);
  s = await t.move([
    { until: "s.y <= 3.4 || s.dying", max: 200 },
    { hold: "right jump", steps: J },
    { hold: "right", until: "(s.y >= 4.98 && s.vy === 0) || s.dying || s.y < 1.5", max: 200 },
    { hold: "right", until: "s.x >= 23 || s.dying", max: 200 },
  ]);
  await t.check("stand on a tile until it drops with you: the gem on the way down, then an air jump back up onto the bridge, and on across", s.gem === "you" && s.y === 5 && s.x >= 23 && !s.dying, s);
  await leaveWithGem(t, 14, "on across what's left of the bridge");
});

test("the gem in room 15", async ({ page }) => {
  await openRoom(page, 15);
  const t = new Kit(page);
  await t.restart(300);
  await t.walkTo(6.2);
  await t.nextLoop();
  await t.move([{ steps: 60 }]);
  let s = await t.walkTo(8);
  await t.check("a past self that goes straight to the plate takes the gem first", s.gem === "past", s);
  await t.fresh();
  await t.atFrame(90);
  await t.walkTo(6.2);
  await t.nextLoop();
  s = await t.walkTo(11);
  await t.check("a past self that waits a moment: you take it on the way", s.gem === "you", s);
  s = await t.sparkClimb(1, 14, 10);
  await t.check("then the spark climb to the ledge, as before", s.y === 10, s);
  await leaveWithGem(t, 15, "through the door it holds open");
});

test("the gem in room 16", async ({ page }) => {
  await openRoom(page, 16);
  const t = new Kit(page);
  const cross = (jumpAt?: number) =>
    t.move([
      { hold: "right", until: `s.x >= ${jumpAt ?? 99} || s.x >= 23.2 || s.dying`, max: 300 },
      ...(jumpAt ? [{ hold: "right jump", steps: J }, { hold: "right", until: "s.x >= 23.2 || s.dying", max: 300 }] : []),
    ]);
  await t.frames(240);
  await t.walkTo(23.2);
  const arrived = (await t.st()).frame;
  await t.nextLoop();
  let s = await cross();
  await t.check("walking across passes under it", s.gem === "there" && !s.dying, s);
  await t.fresh();
  await t.frames(240);
  await t.walkTo(23.2);
  await t.nextLoop();
  await t.walkTo(15.6);
  s = await t.move([{ hold: "jump", steps: J }, { until: "s.y < 4.5 || (s.vy === 0 && s.stillFor > 30) || s.dying", max: 200 }]);
  await t.check("a jump in place on the bridge: the tile has gone when you land", s.y < 4.5 || s.dying, s);
  await t.fresh();
  await t.frames(240);
  await t.walkTo(23.2);
  const arrived2 = (await t.st()).frame;
  await t.nextLoop();
  s = await cross(15.4);
  await t.check("a jump forward as you cross takes it, landing on fresh tiles", s.gem === "you" && !s.dying && s.x >= 23.2, s);
  await t.walkTo(25.6);
  await t.atFrame(arrived2 + 20);
  await leaveWithGem(t, 16, "the past self still crosses late and holds the plate");
});

test("the gem in room 17", async ({ page }) => {
  await openRoom(page, 17);
  const t = new Kit(page);
  await t.frames(240);
  await t.walkTo(24);
  await t.sparkClimb(-1, 20.5, 10);
  await t.walkTo(11.6);
  const onPlate = (await t.st()).frame;
  await t.nextLoop();
  await t.walkTo(11);
  let s = await t.sparkClimb(1, 14, 10);
  await t.check("the spark climb to the exit ledge passes under it", s.y === 10 && s.gem === "there", s);
  await t.walkTo(23);
  s = await t.move([{ hold: "jump", steps: J }, { steps: 8 }, { hold: "jump", steps: J }, { until: SETTLED, max: 160 }]);
  await t.check("a double jump from the ledge takes it", s.gem === "you" && s.y === 10, s);
  await t.walkTo(24.5);
  await t.atFrame(onPlate + 20);
  await leaveWithGem(t, 17, "out through the door");
});

test("the gem in room 18", async ({ page }) => {
  await openRoom(page, 18);
  const t = new Kit(page);
  await t.frames(240);
  await t.walkTo(17.2);
  const onPlate = (await t.st()).frame;
  await t.nextLoop();
  await t.walkTo(16.2);
  let s = await t.sparkClimb(1, 19, 14);
  await t.check("the spark climb to the exit ledge passes it by", s.y === 14 && s.gem === "there", s);
  await t.fresh();
  await t.frames(240);
  await t.walkTo(17.2);
  await t.nextLoop();
  await t.walkTo(17.6);
  await t.move([{ until: SETTLED, max: 60 }]);
  s = await t.move([{ hold: "jump", steps: J }, { steps: 8 }, { hold: "jump", steps: J }, { until: SETTLED, max: 160 }]);
  await t.check("a double jump from the plateau on the way takes it", s.gem === "you" && s.y === 5, s);
  await t.walkTo(16.2);
  s = await t.sparkClimb(1, 19, 14);
  await t.check("and the spark climb still reaches the exit ledge", s.y === 14, s);
  await t.walkTo(27);
  await t.atFrame(onPlate + 20);
  await leaveWithGem(t, 18, "out through the door");
});

test("the gem in room 19", async ({ page }) => {
  await openRoom(page, 19);
  const t = new Kit(page);
  const cross = (double: boolean) =>
    t.move([
      { hold: "right", until: "s.x >= 11.4 || s.dying", max: 200 },
      { hold: "right jump", steps: J },
      ...(double ? [{ hold: "right", steps: 6 }, { hold: "right jump", steps: J }] : []),
      { hold: "right", until: "s.x >= 26.6 || s.dying", max: 300 },
    ]);
  await t.atFrame(75);
  await t.walkTo(2.9);
  await t.nextLoop();
  let s = await cross(false);
  await t.check("the hop over the gap passes under the gem", s.x >= 26.6 && !s.dying && s.gem === "there", s);
  await t.fresh();
  await t.atFrame(90);
  await t.walkTo(2.9);
  await t.nextLoop();
  s = await cross(true);
  await t.check("a double jump over the gap takes it, and you still get across", s.x >= 26.6 && !s.dying && s.gem === "you", s);
  await leaveWithGem(t, 19, "you keep moving");
});

test("the gem in room 20", async ({ page }) => {
  await openRoom(page, 20);
  const t = new Kit(page);
  await t.walkTo(7);
  await t.nextLoop();
  await t.walkTo(7.4);
  await t.nextLoop();
  let s = await t.walkTo(15.05);
  await t.check("walking out passes under it", s.gem === "there", s);
  await t.move([{ until: SETTLED, max: 60 }]);
  s = await t.move([{ hold: "jump", steps: J }, { until: SETTLED, max: 120 }]);
  await t.check("a plain jump falls short", s.gem === "there", s);
  s = await t.move([{ hold: "jump", steps: J }, { steps: 8 }, { hold: "jump", steps: J }, { until: SETTLED, max: 160 }]);
  await t.check("a double jump takes it", s.gem === "you", s);
  await leaveWithGem(t, 20, "out while your past selves hold the door");
});

test("the gem in room 21", async ({ page }) => {
  await openRoom(page, 21);
  const t = new Kit(page);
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
  await shelf();
  await t.nextLoop();
  await shelf();
  await t.nextLoop();
  await t.walkTo(16.6);
  await t.nextLoop();
  let s = await t.walkTo(5.6);
  s = await t.move([{ hold: "jump", steps: J }, { steps: 8 }, { hold: "jump", steps: J }, { until: SETTLED, max: 160 }]);
  await t.check("a double jump from the floor can't reach it", s.gem === "there", s);
  s = await shelf();
  s = await t.move([{ hold: "jump", steps: J }, { until: SETTLED, max: 120 }]);
  await t.check("up on the shelf, a plain jump falls short", s.gem === "there" && s.y === 6, s);
  s = await t.move([{ hold: "jump", steps: J }, { steps: 8 }, { hold: "jump", steps: J }, { until: SETTLED, max: 160 }]);
  await t.check("a double jump from the shelf takes it", s.gem === "you" && s.y === 6, s);
  await leaveWithGem(t, 21, "then down and out through both doors");
});

test("the gem in room 22", async ({ page }) => {
  await openRoom(page, 22);
  const t = new Kit(page);
  await t.walkTo(10.6);
  await t.nextLoop();
  await t.walkTo(4.6);
  let s = await t.move([{ hold: "right jump", steps: J }, { hold: "right", until: "s.x >= 9 && s.stillFor === 0", max: 120 }]);
  await t.check("a plain jump over the switch passes under it", s.gem === "there" && s.switches[0] === true, s);
  await t.fresh();
  await t.walkTo(10.6);
  await t.nextLoop();
  await t.walkTo(4.6);
  s = await t.move([{ hold: "right jump", steps: J }, { hold: "right", steps: 8 }, { hold: "right jump", steps: J }, { hold: "right", until: "(s.vy === 0 && s.y <= 1.02) || s.dying", max: 160 }]);
  await t.check("a double jump over the switch takes it, landing past the switch (still on)", s.gem === "you" && s.x >= 8.2 && s.switches[0] === true, s);
  await leaveWithGem(t, 22, "out while the switch stays on");
});

test("the gem in room 24", async ({ page }) => {
  await openRoom(page, 24);
  const t = new Kit(page);
  const cross = (jump: boolean) =>
    t.move([
      { hold: "right", until: "s.x >= 14.6", max: 200 },
      ...(jump ? [{ hold: "right jump", steps: J }, { hold: "right", steps: 8 }, { hold: "right jump", steps: J }] : []),
      { hold: "right", until: "s.x >= 23.5 || s.dying", max: 300 },
    ]);
  const setUp = async () => {
    await t.walkTo(9.6);
    await t.frames(180);
    await t.walkTo(1.6);
    await t.nextLoop();
    await t.walkTo(11);
    return t.wait("s.gates[0] === 1", 400);
  };
  await t.restart(300);
  await setUp();
  let s = await cross(false);
  await t.check("walking across the sunk spikes passes under it", s.gem === "there" && !s.dying, s);
  await t.fresh();
  await setUp();
  s = await cross(true);
  await t.check("a double jump as you cross takes it, landing before the spikes come back", s.gem === "you" && !s.dying && s.x >= 23.5, s);
  await t.wait("s.gates[1] === 1", 400);
  await leaveWithGem(t, 24, "out once your past self is back on b");
});

test("the gem in room 25", async ({ page }) => {
  await openRoom(page, 25);
  const t = new Kit(page);
  const board = () =>
    t.move([
      { hold: "right", until: "s.x >= 6", max: 120 },
      { hold: "right jump", steps: J },
      { hold: "right", until: "s.x >= 8.4", max: 60 },
      { until: SETTLED, max: 120 },
    ]);
  const go = (to: number) =>
    t.move([
      { hold: "right", until: "s.x >= 6", max: 120 },
      { hold: "right jump", steps: J },
      { hold: "right", until: `s.x >= ${to}`, max: 400 },
    ]);
  await go(23.6);
  await t.nextLoop();
  await go(24.6);
  await t.nextLoop();
  await go(20);
  await t.nextLoop();
  await board();
  await t.wait("s.y >= 11.9", 700);
  let s = await t.liftToShelf("s.x >= 19.9", 300);
  await t.check("along the shelf, it's overhead", s.gem === "there" && s.y === 12, s);
  s = await t.move([{ until: SETTLED, max: 60 }, { hold: "jump", steps: J }, { until: SETTLED, max: 160 }]);
  await t.check("a jump from the shelf takes it", s.gem === "you" && s.y === 12, s);
  await leaveWithGem(t, 25, "out through the door on the shelf");
});

test("the gem in room 23", async ({ page }) => {
  await openRoom(page, 23);
  const t = new Kit(page);
  await t.restart(300);
  await t.walkTo(14.6);
  await t.nextLoop();
  await t.walkTo(12.4);
  await t.nextLoop();
  await t.move([{ steps: 60 }]); // a human's moment to react: a past self that set off at once is ahead
  let s = await t.walkTo(12.4);
  await t.check("past selves that set off at once go through the tunnel first, and take it", s.gem === "past", s);
  await t.fresh();
  await t.atFrame(90);
  await t.walkTo(14.6);
  await t.nextLoop();
  await t.atFrame(90);
  await t.walkTo(12.4);
  await t.nextLoop();
  s = await t.walkTo(12.4);
  await t.check("past selves that wait: you go through first and take it", s.gem === "you", s);
  await t.wait("s.gates[0] === 1", 400);
  await leaveWithGem(t, 23, "the switch still ends up on (three crossings)");
});

test("the gem in room 26", async ({ page }) => {
  await openRoom(page, 26);
  const t = new Kit(page);
  const toBank = (to: number) =>
    t.move([
      { hold: "right", until: "s.x >= 7.9", max: 200 },
      { hold: "right jump", steps: J },
      { hold: "right", until: `s.x >= ${to}`, max: 120 },
      { until: SETTLED, max: 120 },
    ]);
  const board = async () => {
    await t.wait("s.ferry !== null && s.ferry <= 13.05", 900);
    return t.walkTo(14.3);
  };
  const setUp = async () => {
    await t.walkTo(4.6);
    await t.nextLoop();
    await toBank(9.4);
    await t.nextLoop();
    await toBank(11.9);
    await board();
    await t.wait("s.ferry >= 19.95", 600);
    await t.walkTo(25.6, 300);
    await t.nextLoop();
    await toBank(11.9);
    return board();
  };
  const landed = "(s.vy === 0 && s.y <= 3.02) || s.dying";
  await setUp();
  await t.wait("s.ferry >= 15.6", 300);
  let s = await t.move([{ hold: "jump", steps: J }, { until: landed, max: 160 }]);
  await t.check("a plain jump from the ferry falls short", s.gem === "there" && !s.dying && s.y === 3, s);
  s = await t.wait("s.ferry >= 19.95", 600);
  await t.check("riding across passes under it", s.gem === "there", s);
  await t.fresh();
  await setUp();
  await t.wait("s.ferry >= 15.3", 300);
  s = await t.move([{ hold: "jump", steps: J }, { steps: 8 }, { hold: "jump", steps: J }, { hold: "right", until: landed, max: 200 }]);
  await t.check("a double jump from the ferry takes it; it doesn't carry you, so steer to land back on it", s.gem === "you" && !s.dying && s.y === 3, s);
  await t.wait("s.ferry >= 19.95", 600);
  await t.walkTo(26.5, 300);
  await leaveWithGem(t, 26, "on across");
});

test("the gem in room 27", async ({ page }) => {
  await openRoom(page, 27);
  const t = new Kit(page);
  const rideUp = async (to: number) => {
    await t.atFrame(205);
    await t.boardLift();
    await t.wait("s.y >= 11.9", 400);
    return t.liftToShelf(`s.x >= ${to}`, 300);
  };
  await rideUp(22.6);
  await t.nextLoop();
  await rideUp(23.8);
  await t.nextLoop();
  let s = await rideUp(25.5);
  await t.check("the ride up and along the shelf passes over it", s.gem === "there", s);
  await t.fresh();
  await rideUp(22.6);
  await t.nextLoop();
  await rideUp(23.8);
  // From the very start of the next loop, in one go: right to the gem, then back and onto the lift.
  s = await t.move([
    { until: "s.frame <= 3", max: 1300 },
    { hold: "right", until: "s.x >= 20.05", max: 200 },
  ]);
  await t.check("it's the other way from the lift: you take it", s.gem === "you", s);
  s = await t.move([
    { hold: "left", until: "s.x <= 14.3", max: 200 },
    { until: "s.lifts[0] <= 1.05", max: 300 }, // don't jump into it while it's still coming down
    { hold: "left jump", steps: J },
    { hold: "left", until: "s.x <= 10.2", max: 120 },
    { until: SETTLED, max: 120 },
  ]);
  await t.check("run back, wait for the lift to come down, and board it", s.y === 2 && s.x <= 11 && s.frame <= 262, s);
  await t.wait("s.y >= 11.9", 400);
  await leaveWithGem(t, 27, "up, along the shelf and out");
});

test("the gem in room 28", async ({ page }) => {
  await openRoom(page, 28);
  const t = new Kit(page);
  await t.restart(300);
  const toDoor = () =>
    t.move([
      { hold: "right", until: "s.x >= 12.6", max: 300 },
      { hold: "right jump", steps: J },
      { hold: "right", until: "s.x >= 19", max: 120 },
      { hold: "right", until: "s.x >= 27", max: 300 },
    ]);
  await t.walkTo(3.9);
  await t.nextLoop();
  await t.move([{ steps: 90 }]);
  let s = await toDoor();
  await t.check("a past self that goes straight back to the plate takes the gem first", s.gem === "past", s);
  await t.fresh();
  await t.atFrame(90);
  await t.walkTo(3.9);
  await t.nextLoop();
  s = await t.walkTo(3.6);
  await t.check("a past self that waits: you take it back first", s.gem === "you", s);
  await toDoor();
  await t.wait("s.gates[0] === 1", 300);
  await leaveWithGem(t, 28, "it still steps on in time to open the door");
});
