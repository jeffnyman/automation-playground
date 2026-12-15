import { J, type Kit } from "./kit.ts";

// The reach probes, from Tapestry's room checker. Rooms 10 and 12 have a
// high shelf that's meant to be reached only by riding a lift that a
// past self drives. A player who could get there some other way would
// skip the room's idea. These try the two other ways a player would.
//
// The original watched the wraith from outside, sampling its position
// every 4 ms of real time. Here the driver records the highest value on
// every game step (a move's `watch`), so no step can slip between
// samples.

// Wall climbing: cling to the left wall at every height from the shelf
// up, then jump away and double jump toward the shelf, in a spread of
// timings. None may land on the shelf, which starts at `shelfX` with its
// top at row `shelfY`.
export async function wallClimbProbe(t: Kit, shelfY: number, shelfX: number) {
  let made: object | null = null;
  let furthest = 0;
  for (let h = shelfY; h <= 15; h++) {
    for (const away of [1, 6]) {
      for (const doubleJumpAfter of [16, 28, 40]) {
        await t.cling(1, h);
        const s = await t.move(
          [
            { hold: "left", steps: 2 },
            { hold: "left jump", steps: 1 },
            { hold: "right jump", steps: away },
            { hold: "right", steps: doubleJumpAfter },
            { hold: "right jump", steps: 18 },
            {
              hold: "right",
              until: `(s.y === ${shelfY} && s.x >= ${shelfX - 0.8} && s.stillFor >= 4) || s.y < ${shelfY - 0.05}`,
              max: 400,
            },
          ],
          // How far right the wraith got while at or above the shelf.
          { watch: `s.y >= ${shelfY} ? s.x : 0` },
        );
        furthest = Math.max(furthest, s.peak!);
        if (s.y === shelfY && s.x >= shelfX - 0.8) made = { h, away, doubleJumpAfter, ...s };
      }
    }
  }
  await t.check(
    `wall jumps can't reach the high shelf (furthest at shelf height: x ${furthest.toFixed(1)}, shelf starts at ${shelfX})`,
    !made,
    made ?? undefined,
  );
  await t.restart();
  return furthest;
}

// Jumping off the lift: from the lift at rest (boarded by `board`), a full
// double jump, with the second jump at a spread of timings, mustn't
// reach the shelf.
export async function liftJumpProbe(t: Kit, shelfY: number, board = () => t.boardLift()) {
  let highest = 0;
  for (const gap of [10, 16, 22, 30]) {
    await t.restart();
    await board();
    const s = await t.move(
      [{ hold: "jump", steps: J }, { steps: gap }, { hold: "jump", steps: J }, { until: "s.stillFor >= 4", max: 240 }],
      { watch: "s.y" },
    );
    highest = Math.max(highest, s.peak!);
  }
  await t.check(
    `a double jump from the resting lift falls short of the shelf (feet reach row ${highest.toFixed(2)}, shelf top ${shelfY})`,
    highest < shelfY - 0.25,
  );
  await t.restart();
  return highest;
}
