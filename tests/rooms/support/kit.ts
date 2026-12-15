import { expect, type Page, test } from "@playwright/test";
import type { Segment, State } from "./driver.ts";
import { idle, move, prepare, state } from "./local-tapestry.ts";

// The room checker's vocabulary: a port of `kit()` in Tapestry's
// tools/rooms/check.mjs. Each room's check is written in these words,
// so a room reads as a short story of what a player does there.

// Game steps (1/60 s) in a number of milliseconds.
export const steps = (ms: number) => Math.round(ms / (1000 / 60));

// How long a jump key is held: a full jump. The game cuts a jump short
// when the key is let go early, so a check that only taps jump
// understates what a player can reach.
export const HOLD = 280;
export const J = steps(HOLD);

// A condition: standing (not just passing through) on row `top`, between
// xMin and xMax.
export const standsOn = (top: number, xMin = -1e9, xMax = 1e9) =>
  `(s.y === ${top} && s.x >= ${xMin} && s.x <= ${xMax} && s.stillFor >= 4)`;

// A condition: settled somewhere, after a jump.
export const SETTLED = "s.stillFor >= 4";

export class Kit {
  constructor(readonly page: Page) {}

  st = () => state(this.page);
  move = (segments: Segment[], options?: { release?: boolean }) => move(this.page, segments, options);

  // Waits, holding nothing, until a condition holds.
  wait = (until: string, max = 900) => this.move([{ until, max }]);

  // Waits this many frames of the loop, or until it loops.
  frames = (n: number) => this.wait(`s.frame >= s0.frame + ${n} || s.echoes !== s0.echoes`, n + 120);

  // Waits until the loop's frame counter reaches `f`.
  atFrame = (f: number) => this.wait(`s.frame >= ${f}`, 3000);

  async walkTo(x: number, max = 600) {
    const right = x > (await this.st()).x;
    return this.move([{ hold: right ? "right" : "left", until: right ? `s.x >= ${x}` : `s.x <= ${x}`, max }]);
  }

  // Until time has looped once more. Once the room's limit on past
  // selves is reached, the oldest fades instead of the count going up.
  nextLoop = () =>
    this.wait("s.echoes > s0.echoes || (s0.echoes === s0.keep && s.frame < s0.frame) || s.room !== s0.room", 1800);

  // Holds right until the room changes (the exit) or the wraith dies.
  leave = (max = 540) => this.move([{ hold: "right", until: "s.room !== s0.room", max }]);

  // After a death or a probe: waits for the wraith to come back, then
  // starts the room over with R.
  async fresh() {
    await this.move([{ until: "!s.dying", max: 360, whileDying: true }]);
    await idle(this.page, 1200);
    await this.page.keyboard.press("KeyR");
    await idle(this.page, 400);
  }

  // Loads the same room again.
  async reload() {
    await this.page.goto(this.page.url());
    await prepare(this.page);
  }

  // Rooms 1 to 3: from a launch spot, double jump up and right onto a
  // ledge whose top is row `stand`, starting at x0.
  async climbLedge(launch: number, x0: number, stand: number) {
    await this.walkTo(launch);
    return this.move([
      { hold: "right jump", steps: 13 },
      { hold: "right", steps: 3 },
      { hold: "right jump", until: `s.y >= ${stand + 0.2}`, max: 90 },
      { hold: "right", until: `s.x >= ${x0 + 0.3}`, max: 120 },
      { until: SETTLED, max: 180 },
    ]);
  }

  // A named check. Like the original's, it records a result and carries
  // on, so one room reports all of its checks; the state it was judged
  // on goes into the report with it.
  async check(name: string, ok: boolean, detail?: State | object) {
    test.info().annotations.push({ type: ok ? "ok" : "FAIL", description: `${name}  ${JSON.stringify(detail)}` });
    await test.step(name, async () => {
      expect.soft(ok, `${name}\n${JSON.stringify(detail)}`).toBe(true);
    });
  }
}
