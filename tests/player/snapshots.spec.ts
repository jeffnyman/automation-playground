import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expect, openLocalGame, test } from "./support/local-game.ts";

// Snapshots: a planner tries a move by playing it, then restores a
// snapshot and tries another. That only works if restoring really puts
// everything back. The test for that isn't "restore, then do the same
// thing again": it's "restore, do something else, restore, then do the
// first thing again". A leak is a trace that one try leaves behind for
// the next.

const win = JSON.parse(readFileSync(new URL("../fixtures/improbable-map0-seed1-win.json", import.meta.url), "utf8"));

interface Branches {
  // How far into the recorded win to take the snapshot.
  at: number;
  pairs: number;
  // Seeds the random moves.
  movesSeed?: number;
  saveFallPoses?: boolean;
  saveScene?: boolean;
}

// Takes a snapshot partway through the recorded win, then, for pairs of
// random move sequences A and B: plays A, restores, plays B, restores,
// and plays A again. Counts the pairs where A's two plays differed.
async function tryBranches(page: Page, { at, pairs, movesSeed = 1, saveFallPoses = true, saveScene = true }: Branches) {
  await openLocalGame(page, { map: win.map, seed: win.seed, cheats: win.cheats });
  return page.evaluate(
    ({ frames, at, pairs, movesSeed, saveFallPoses, saveScene }) => {
      const h = window.__h;
      h.saveFallPoses = saveFallPoses;
      h.saveScene = saveScene;
      for (const bits of frames.slice(0, at)) h.step(bits);

      // Moves: walks, jumps, lifts and searches, held for a while each.
      let state = movesSeed;
      const random = () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
      const moves = () => {
        const out: number[] = [];
        while (out.length < 150) {
          const bits = [0, 1, 2, 4, 8, 4 | 16, 8 | 16, 16][Math.floor(random() * 8)];
          for (let n = 2 + Math.floor(random() * 20); n > 0; n--) out.push(bits);
        }
        return out;
      };
      const play = (input: number[]) =>
        input.map((bits) => (h.step(bits), `${h.agent.x},${h.agent.y},${h.agent.action},${h.scene()}`));

      const snapshot = h.snapshot();
      let leaks = 0;
      let falls = 0;
      for (let i = 0; i < pairs; i++) {
        const [a, b] = [moves(), moves()];
        const first = play(a);
        h.restore(snapshot);
        if (play(b).some((s) => s.includes(",fall,"))) falls++;
        h.restore(snapshot);
        const again = play(a);
        h.restore(snapshot);
        if (first.join(";") !== again.join(";")) leaks++;
      }
      return { room: h.game.roomId, leaks, falls };
    },
    { frames: win.frames as number[], at, pairs, movesSeed, saveFallPoses, saveScene },
  );
}

// Rooms 25, 27 and 10 of the recorded win, with plenty of falling in
// each. Room 27 is where the game repo's agent once got stuck.
for (const at of [400, 1300, 3500]) {
  test(`a restored snapshot plays the same future, whatever was tried in between (step ${at})`, async ({ page }) => {
    const result = await tryBranches(page, { at, pairs: 100 });
    test.info().annotations.push({ type: "run", description: `room ${result.room}; ${result.falls} of the B tries fell` });
    expect(result.falls, "B tries that fell").toBeGreaterThan(0);
    expect(result.leaks).toBe(0);
  });
}

// The game only rewrites the first falling pose when a fall starts from
// a jump or a run. A fall that starts any other way (standing on a lift
// that moves away, say) uses whatever pose the last fall left. So a try
// that falls out of a jump can change how the next try's fall lands.
// It's rare in random moves, about one pair in two hundred, so this pins
// a set of moves, found by searching move seeds, that shows it in room
// 27. With the fall poses saved, the same search found no leaks.
test("without saving the fall poses, a tried fall leaks into the next try", async ({ page }) => {
  const result = await tryBranches(page, { at: 1300, pairs: 100, movesSeed: 2, saveFallPoses: false });
  expect(result.leaks).toBeGreaterThan(0);
});

test("without saving the scene, a try that leaves the room leaks into the next", async ({ page }) => {
  const result = await tryBranches(page, { at: 400, pairs: 100, saveScene: false });
  expect(result.leaks).toBeGreaterThan(0);
});

