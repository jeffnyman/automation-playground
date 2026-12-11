import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { GAMES } from "./games.ts";
import { seedMathRandom } from "./seeded-random.ts";

// A recorded run: one number per frame, with bits for
// up 1, down 2, left 4, right 8 and fire 16.
export interface Recording {
  level: number;
  player: string;
  seed: number;
  frames: number[];
}

export const TRAINING_ONE_WIN: Recording = JSON.parse(
  readFileSync(new URL("../fixtures/gauntlet-training1-win.json", import.meta.url), "utf8"),
);

// The keyboard keys player one uses, by input bit.
export const KEYS: ReadonlyArray<readonly [bit: number, key: string]> = [
  [1, "ArrowUp"],
  [2, "ArrowDown"],
  [4, "ArrowLeft"],
  [8, "ArrowRight"],
  [16, "Space"],
];

declare global {
  interface Window {
    // The game's objects are untyped JavaScript.
    game: any;
  }
}

// A second player: the game's computer-controlled buddy, joined through
// its own URL flags as one of its personas (guardian, foodhog, wanderer,
// gloryhog, rusher, freeloader, panicker or rookie), playing as `as`.
export interface Buddy {
  persona: string;
  as: string;
}

export interface LevelOptions {
  level: number;
  player: string;
  buddy?: Buddy;
}

export function levelUrl({ level, player, buddy }: LevelOptions): string {
  const url = `${GAMES.gauntlet}?level=${level}&player=${player}`;
  return buddy ? `${url}&buddy=${buddy.persona}&buddyas=${buddy.as}` : url;
}

// Opens a level with the engine's loop stopped, so the test decides
// when each frame runs.
export async function openSteppedLevel(page: Page, { level, player, seed, buddy }: LevelOptions & { seed: number }) {
  await page.addInitScript(seedMathRandom, seed);

  // The game only rolls for a pain sound once the previous one has
  // finished playing. Audio runs on real time, so reporting every
  // sound as finished keeps the number of random rolls repeatable.
  await page.addInitScript(() => {
    Object.defineProperty(HTMLMediaElement.prototype, "ended", { get: () => true });
  });

  // Freeze the page's clock before it loads, so the engine's loop never
  // gets a frame of its own. Training levels open with a help popup
  // that pauses the game anyway, but most dungeon levels start playing
  // straight away, and without this they would run for however long
  // the test took to take over.
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);

  await page.goto(levelUrl({ level, player, buddy }));
  await page.waitForFunction(
    () => window.game?.map && (window.game.is("help") || window.game.is("playing")),
    null,
    { polling: 100 },
  );

  await page.evaluate(() => {
    window.game.runner.stop();
    window.game.runner.frame = 0;
    if (window.game.is("help")) window.game.resume();
  });
}

// Plays input frames, one game frame each, and returns the frame on
// which player one started leaving through the exit, or -1 if they
// never did.
export function playStepped(page: Page, frames: number[]): Promise<number> {
  return page.evaluate((frames) => {
    const { game } = window;
    const p = game.players[0];
    let exitAt = -1;
    frames.forEach((bits, i) => {
      p.moveUp((bits & 1) !== 0);
      p.moveDown((bits & 2) !== 0);
      p.moveLeft((bits & 4) !== 0);
      p.moveRight((bits & 8) !== 0);
      p.fire((bits & 16) !== 0);
      game.runner.update(game.runner.dstep);
      if (exitAt < 0 && p.exiting) exitAt = i + 1;
    });
    return exitAt;
  }, frames);
}
