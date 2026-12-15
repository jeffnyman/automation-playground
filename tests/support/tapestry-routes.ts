import type { Move } from "./tapestry.ts";

// Routes through the first chapter, as held keys and milliseconds of
// the game's clock. Each starts with the wraith at rest at the room's
// start, and ends once it's heading for the exit: then the test holds
// right until the journey is saved.
//
// They were written by trial against a local build, watching where the
// wraith landed. Under the fake clock, a route that works once works
// every time.

// A running jump onto a ledge, then a double jump onto a higher one.
const doubleJump: Move[] = [["RJ", 220], ["R", 50], ["RJ", 300], ["R", 300], ["", 300]];

export const CHAPTER_ONE: Record<number, Move[]> = {
  // Waking: three ledges, the last only within reach of a double jump.
  1: [
    ["R", 760], ["RJ", 220], ["", 400],
    ["R", 250], ["RJ", 220], ["", 400],
    ["R", 250], ...doubleJump,
  ],
  // Thread: four pillars, each a double jump up from the last.
  2: [["R", 400], ...doubleJump, ...doubleJump, ...doubleJump, ...doubleJump],
  // Again: the way out only opens once time has looped. So spend the
  // first loop, eight seconds long, pacing back and forth, and let the
  // thread burn out. Pacing to the very end means the past self is
  // still on the move when the wraith leaves in the second loop.
  3: [
    ["R", 450], ["", 500], ["L", 300], ["", 2000],
    ["R", 500], ["L", 500], ["R", 500], ["L", 500], ["R", 500], ["L", 500], ["", 2000],
    ["R", 400], ["RJ", 220], ["", 500],
    ["R", 150], ...doubleJump,
  ],
};
