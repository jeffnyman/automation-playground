import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expect, openLocalGame, test } from "./support/local-game.ts";

// Planning inside a room, with the game itself as the model of its own
// physics.

const CHEATS = ["stayforever", "timelord"];

// The game repo's agent surveyed every room from every door, and saved
// what it found: the furniture it could reach, the doors it could
// leave by, and how many moves it tried.
const survey: { room: number; from: string; explored: number; reachable: number; total: number; exits: string[] }[] =
  JSON.parse(readFileSync(new URL("../fixtures/improbable-survey.json", import.meta.url), "utf8"));

async function inRoom25(page: Page) {
  await openLocalGame(page, { map: 0, seed: 1, cheats: CHEATS });
  await page.evaluate(() => {
    const h = window.__h;
    h.until(() => h.scene() === "elevator", 600);
    h.planner.goToRoom(25);
  });
}

test("a plan found by trying moves works when it's played for real", async ({ page }) => {
  await inRoom25(page);
  const result = await page.evaluate(() => {
    const h = window.__h;
    const chair = h.game.room.getFurnitureItems()[0];
    const before = h.status();
    const path = h.planner.plan(() => h.agent.standingOnFurniture() === chair);
    // Planning tried thousands of moves, and left the game as it was.
    const afterPlanning = h.status();
    h.planner.execute(path);
    return { path, tried: h.planner.lastPlan.tried, before, afterPlanning, there: h.agent.standingOnFurniture() === chair };
  });
  test.info().annotations.push({ type: "plan", description: `${result.path.join(" ")} (${result.tried} moves tried)` });
  expect(result.afterPlanning).toEqual(result.before);
  expect(result.there).toBe(true);
});

test("searching a piece of furniture empties it", async ({ page }) => {
  await inRoom25(page);
  const searched = await page.evaluate(() => {
    const h = window.__h;
    return h.game.room.getFurnitureItems().map((f: any) => h.planner.search(f) && !f.isVisible());
  });
  expect(searched).toEqual([true, true, true]);
});

// The survey checks against the game repo's results to the move: the
// same rooms, the same reachable furniture and doors, and the same
// number of moves tried. Room 17 is one-way: entered from the right,
// its bookcase and its left door are out of reach.
const quickSurvey = survey.filter((s) => s.room === 17 || s.room === 24 || s.room === 29);
for (const expected of quickSurvey) {
  test(`surveying room ${expected.room} from the ${expected.from} finds what the original agent found`, async ({ page }) => {
    await openLocalGame(page, { map: 0, seed: 1, cheats: CHEATS });
    const found = await page.evaluate(
      ({ room, from }) => {
        const h = window.__h;
        h.until(() => h.scene() === "elevator", 600);
        return h.planner.survey(room, from);
      },
      { room: expected.room, from: expected.from },
    );
    expect(found).toMatchObject({
      reachable: expected.reachable,
      total: expected.total,
      exits: expected.exits,
      tried: expected.explored,
    });
  });
}

// The whole survey: 48 room-and-door pairs, about six million moves.
// Ten minutes or so, so only on request.
test.describe("the whole survey", () => {
  test.skip(!process.env.PLAYER_FULL_SURVEY, "set PLAYER_FULL_SURVEY=1 to survey every room");
  for (const expected of survey) {
    test(`room ${expected.room} from the ${expected.from}`, async ({ page }) => {
      await openLocalGame(page, { map: 0, seed: 1, cheats: CHEATS });
      const found = await page.evaluate(
        ({ room, from }) => {
          const h = window.__h;
          h.until(() => h.scene() === "elevator", 600);
          return h.planner.survey(room, from);
        },
        { room: expected.room, from: expected.from },
      );
      expect(found).toMatchObject({ reachable: expected.reachable, exits: expected.exits, tried: expected.explored });
    });
  }
});

// The survey exists because of room 24. The game used to keep the agent
// up only while half its foot rested on something solid. The jump from
// room 24's right-hand lift lands on a ledge with only a couple of foot
// pixels on it, so the agent fell, and the room's upper floors were out
// of reach. The survey found it; the original game, checked in an
// emulator, lets that landing hold, and the game was changed to match.
// Putting the old rule back, the survey finds it again.
test("with the old landing rule, room 24's furniture is out of reach", async ({ page }) => {
  await openLocalGame(page, { map: 0, seed: 1, cheats: CHEATS });
  const found = await page.evaluate(() => {
    const h = window.__h;
    h.until(() => h.scene() === "elevator", 600);
    // The game's isFalling, as it was: standing needs half the foot.
    h.agent.isFalling = function (this: any) {
      if (h.cheats.canWalkOnAir()) return false;
      if (!["stand", "run", "jump", "fall"].includes(this.action)) return false;
      if (this.x >= 303 || this.x <= -20) return false;
      const mask = this.collisionMap[this.direction][this.action][this.actionPhase];
      if (!mask) return false;
      const foot = mask.split(",").slice(-2)[0] ?? "";
      let footPixels = 0;
      for (let i = 0; i < 35; i++) if (foot[i] !== "0") footPixels++;
      if (!footPixels) return false;
      if ((this.y + 39) % 8) return true;
      const level = (this.y + 39) / 8;
      const roomId = h.game.getRoomId();
      const ground = this.getSafetyPixels(level, roomId, true, h.game.getRoom(roomId)?.getLiftGroups() || []);
      let supported = 0;
      for (let i = 0; i < 35; i++) if (foot[i] !== "0" && ground[this.x + i] !== "0") supported++;
      return supported < Math.ceil(footPixels / 2);
    };
    return h.planner.survey(24, "right");
  });
  expect(found.reachable).toBe(0);
  expect(found.unreachable).toHaveLength(2);
});
