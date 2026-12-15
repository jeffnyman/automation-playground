// The in-page driver: a port of the driver in Tapestry's room checker
// (tools/rooms/check.mjs, "Driving the game"), installed after the game
// has started (see local-tapestry.ts).
//
// A move is a list of segments. Each segment holds some keys, either for
// a number of game steps or until a condition on the game's state holds,
// and the condition is checked on every step, inside the game, through
// a hook the game provides for exactly this: gc.onStep, called at the
// start of every update. So a jump held for 17 steps is held for 17
// steps, however busy the machine is.
//
// The conditions are written as strings of JavaScript about `s`, the
// state on this step, and `s0`, the state when the move began: for
// example 's.x >= 6.5' or 's.room !== s0.room'. Positions are in tiles
// (40 pixels), y-up, at the wraith's feet.
//
// What's new here is time (see time.ts): a move starts time running, and
// stops it on the step the move ends.
//
// This function is copied into the page, so it can't use anything from
// outside itself.

export interface Segment {
  // Keys to hold: any of "left", "right" and "jump", space-separated.
  hold?: string;
  steps?: number;
  until?: string;
  // Steps to wait for `until` before giving up (default 900).
  max?: number;
  // Keep going even while the wraith is dying.
  whileDying?: boolean;
}

export interface State {
  room: number;
  frame: number;
  echoes: number;
  keep: number;
  x: number;
  y: number;
  dying: boolean;
  ferry: number | null;
  saws: number[];
  spark: boolean;
  gates: number[];
  switches: boolean[];
  lifts: number[];
  gem: string | null;
  vy: number;
  airJumpUsed: boolean;
  stillFor?: number;
  // How a move ended: "done", "dying", "timeout", or "stalled" (the game
  // stopped stepping, as it does while a passage is open).
  ended?: string;
  // The largest value a move's `watch` expression took.
  peak?: number;
}

export async function installDriver(sourceBase: string) {
  const [{ echoRoom }, { character }, { map }, { input }, { gc }] = await Promise.all([
    import(`${sourceBase}echo/echo.ts`),
    import(`${sourceBase}character/character.ts`),
    import(`${sourceBase}map/map.ts`),
    import(`${sourceBase}input.ts`),
    import(`${sourceBase}core/config.ts`),
  ]);
  const time = (window as any).__time;

  const state = () => {
    const p = character.position();
    const r = echoRoom.state();
    const m = map.getMap();
    const ferry = m.solids.find((b: any) => b.w === 120 && b.h === 40 && !b.isStill);
    return {
      room: r.room + 1,
      frame: r.frame,
      echoes: r.echoes,
      keep: r.keep,
      x: +(p.x / 40).toFixed(2),
      y: +(p.y / 40).toFixed(2),
      dying: character.isDying(),
      ferry: ferry ? ferry.x / 40 : null,
      saws: m.hazards.filter((h: any) => h.type === 5).map((h: any) => +(h.y / 40).toFixed(2)),
      spark: m.hazards.some((h: any) => h.type === 3 && h.active),
      gates: m.solids.filter((b: any) => "progress" in b).map((b: any) => +b.progress.toFixed(1)),
      switches: m.solids.filter((b: any) => "on" in b).map((b: any) => b.on),
      lifts: m.solids.filter((b: any) => "running" in b).map((b: any) => +(b.y / 40).toFixed(2)),
      gem: (() => {
        const g = m.hazards.find((h: any) => h.type === 8);
        return g ? (g.takenBy ?? "there") : null;
      })(),
      vy: +character.snapshot().velocity.y.toFixed(2),
      airJumpUsed: character.snapshot().jump.done,
    };
  };

  const hold = (keys = "") => {
    input.left = keys.includes("left");
    input.right = keys.includes("right");
    input.jump = keys.includes("jump");
  };

  // The move under way, and its result once it's over.
  const rc: any = ((window as any).__rc = { state, result: null, done: true });

  // `watch`, if given, is an expression about `s` worked out on every
  // step; the move's result reports the largest value it took, as
  // `peak`. The reach probes use it to find how high or far the wraith
  // ever got.
  rc.move = (segments: any[], release = true, watch?: string) => {
    const s0 = state();
    const tests = segments.map((g) => (g.until ? new Function("s", "s0", `return (${g.until});`) : null));
    const measure = watch ? new Function("s", `return (${watch});`) : null;
    let peak = -Infinity;
    let i = 0;
    let n = 0;
    let stillFor = 0;
    let lastY: number | null = null;
    rc.done = false;
    rc.result = null;
    const finish = (s: any, ended: string) => {
      if (rc.done) return;
      gc.onStep = undefined;
      window.clearInterval(stalled);
      if (release) hold();
      time.running = false;
      rc.result = measure ? { ...s, ended, peak } : { ...s, ended };
      rc.done = true;
    };
    // If the game stops stepping for a second of game time, a passage
    // has opened (leaving a room opens the next one's). End there, and
    // count it as done if that's what the last segment was waiting for.
    let lastStep = time.frames;
    const stalled = window.setInterval(() => {
      if (time.frames - lastStep < 60) return;
      const s = state();
      const last = i === segments.length - 1 && tests[i];
      finish(s, last && tests[i]!(s, s0) ? "done" : "stalled");
    }, 250);
    gc.onStep = () => {
      lastStep = time.frames;
      const s: any = state();
      stillFor = s.y === lastY ? stillFor + 1 : 0;
      lastY = s.y;
      s.stillFor = stillFor;
      if (measure) peak = Math.max(peak, measure(s));
      while (i < segments.length) {
        const g = segments[i];
        if (s.dying && !g.whileDying) return finish(s, "dying");
        const done = g.steps !== undefined ? n >= g.steps : tests[i]!(s, s0);
        if (!done && g.steps === undefined && n >= (g.max ?? 900)) return finish(s, "timeout");
        if (!done) break;
        i++;
        n = 0;
      }
      if (i >= segments.length) return finish(s, "done");
      hold(segments[i].hold);
      n++;
    };
    time.running = true;
  };

  // Lets time run for a while with no move, as when reading a passage.
  rc.idle = (ms: number) => {
    rc.done = false;
    time.stopAt = time.now + ms;
    time.running = true;
    const check = window.setInterval(() => {
      if (time.running) return;
      window.clearInterval(check);
      rc.result = state();
      rc.done = true;
    }, 16);
  };

  // Puts the wraith on the left wall at x `wallX`, height `h`, clinging
  // on the way down, with its air jump unused.
  rc.cling = (wallX: number, h: number) => {
    const snap = character.snapshot();
    snap.position.x = wallX * 40;
    snap.position.y = h * 40;
    snap.velocity.x = 0;
    snap.velocity.y = -1;
    Object.assign(snap.jump, { first: true, second: false, done: false });
    Object.assign(snap, { inAir: true, sinceGround: 99, sinceJumpPress: 99, jumpWasHeld: false, uncut: 0, takeoffY: NaN });
    character.restore(snap);
  };
}
