import { expect, test } from "../support/shared-context.ts";
import { openSteppedLevel } from "../support/gauntlet.ts";
import { playRandomly, type Violation } from "../support/gauntlet-invariants.ts";

// What "inside a wall" means depends on how you measure position.
//
// Things in the game move in fractional steps (the warrior covers 200/60
// of a pixel a frame), but the game decides collisions on whole pixels,
// rounding positions down. The checks in tests/checks use the game's
// rule, and nothing ever ends up inside a wall.
//
// Measured exactly, things overlap walls all the time, by a fraction
// of a pixel, because rounding down can hide up to one pixel. That is
// the design, not a defect, and the precise rule it promises is this:
// nothing is ever a whole pixel inside a wall.

const isPlace = (v: Violation) => v.depth !== undefined;

test("measured exactly, things overlap walls, but never by a whole pixel", async ({ page }) => {
  const deepest: number[] = [];
  let overlaps = 0;

  for (let level = 1; level <= 17; level++) {
    await openSteppedLevel(page, { level, player: "warrior", seed: 1 });
    const { violations } = await playRandomly(page, { inputSeed: 1, frames: 60 * 60, exactPositions: true });

    expect(violations.filter((v) => !isPlace(v)), `level ${level}: rules other than walls`).toEqual([]);
    for (const v of violations.filter(isPlace)) {
      overlaps++;
      deepest.push(v.depth!);
      expect(v.depth, `level ${level}: ${v.rule}, ${v.detail}`).toBeLessThan(1);
    }
  }

  test.info().annotations.push({
    type: "overlaps",
    description: `${overlaps} things overlapped a wall; the deepest went ${Math.max(...deepest)}px in`,
  });
  expect(overlaps).toBeGreaterThan(0);
});
