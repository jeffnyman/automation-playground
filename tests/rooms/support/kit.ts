import { expect, type Page, test } from "@playwright/test";
import type { Segment, State } from "./driver.ts";
import { DEV_URL, idle, move, prepare, state } from "./local-tapestry.ts";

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

// In the mistake checks, the second loop starts this many steps behind
// the first: a player following their past self closely.
export const FOLLOW = 30;

export class Kit {
  // Every check this kit has judged, in order.
  readonly results: { name: string; ok: boolean }[] = [];

  // With `assert: false`, checks are only recorded in `results`: for
  // the checks of the checks in probes.spec.ts, which expect some of
  // them to fail.
  constructor(
    readonly page: Page,
    readonly options: { assert?: boolean } = {},
  ) {}

  st = () => state(this.page);
  move = (segments: Segment[], options?: { release?: boolean; watch?: string }) => move(this.page, segments, options);

  // Game time passing with no move: the original's sleeps.
  sleep = (ms: number) => idle(this.page, ms);

  // Starts the room over with R, and lets `ms` of game time pass.
  async restart(ms = 400) {
    await this.page.keyboard.press("KeyR");
    await idle(this.page, ms);
  }

  // The last room's past selves: how many are still to come, on their
  // way, and home, and how many are recorded ones.
  homecoming = (): Promise<{ waiting: number; coming: number; home: number; recorded: number }> =>
    this.page.evaluate(
      async (source) => (await import(`${source}echo/echo.ts`)).echoRoom.homecoming(),
      new URL("src/", DEV_URL).pathname,
    );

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

  // Waits, clear of the plate, until every saw is up near `top` (its
  // slot), then steps right onto the plate.
  stepWhenSawsUp = (top: number) =>
    this.move([{ until: `s.saws.every((y) => y >= ${top - 0.6})`, max: 600 }, { hold: "right", steps: 12 }]);

  // From the start, jumps left over plate a onto the lift, which rests
  // on the floor at x 8 to 12.
  boardLift = () =>
    this.move([
      { hold: "left", until: "s.x <= 14.3", max: 120 },
      { hold: "left jump", steps: J },
      { hold: "left", until: "s.x <= 10.2", max: 120 },
      { until: SETTLED, max: 120 },
    ]);

  // At the top of the lift: walks right onto the shelf, and keeps going
  // until `then`.
  liftToShelf = (then: string, max: number) => this.move([{ hold: "right", until: then, max }]);

  // Runs toward `dir`, jumps at x `launch`, double jumps `gap` ms later,
  // jumps again once the spark is taken, and lands on row `top`.
  sparkClimb(dir: number, launch: number, top: number, gap = 450) {
    const key = dir > 0 ? "right" : "left";
    return this.move([
      { hold: key, until: dir > 0 ? `s.x >= ${launch}` : `s.x <= ${launch}`, max: 300 },
      { hold: `${key} jump`, steps: J },
      { hold: key, steps: steps(gap) - J },
      { hold: `${key} jump`, steps: J },
      { hold: key, until: "!s.spark", max: 72 },
      // Let go of jump: the game only jumps on a fresh press.
      { hold: key, steps: 2 },
      { hold: `${key} jump`, steps: J },
      { hold: key, until: `${standsOn(top)} || (s.y <= 1.02 && ${SETTLED})`, max: 300 },
    ]);
  }

  // Puts the wraith on the left wall at x `wallX`, height `h`, clinging.
  cling = (wallX: number, h: number) => this.page.evaluate(([x, h]) => (window as any).__rc.cling(x, h), [wallX, h]);

  // Reads one room's row of the woven journey: how many passes of
  // thread, and how many knots (deaths).
  row = (roomIndex: number) =>
    this.page.evaluate(
      async ([source, index]) => {
        const { journey } = await import(`${source}weave/journey.ts`);
        const r = journey.threads().find((x: any) => x.room === index);
        return r && { passes: r.segments.length, knots: r.knots.length };
      },
      [new URL("src/", DEV_URL).pathname, roomIndex] as const,
    );

  // A named check. Like the original's, it records a result and carries
  // on, so one room reports all of its checks; the state it was judged
  // on goes into the report with it.
  async check(name: string, ok: boolean, detail?: State | object) {
    this.results.push({ name, ok });
    if (this.options.assert === false) return;
    test.info().annotations.push({ type: ok ? "ok" : "FAIL", description: `${name}  ${JSON.stringify(detail)}` });
    await test.step(name, async () => {
      expect.soft(ok, `${name}\n${JSON.stringify(detail)}`).toBe(true);
    });
  }
}
