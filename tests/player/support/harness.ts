// The in-page harness: what lets a test take Improbable Mission's
// controls, step by step. It is installed into the page before any of
// the game's own scripts run (see local-game.ts), and it changes
// nothing in the game's code. Everything it does, it does by replacing
// a few things the game borrows from the browser:
//
// 1. Dice. Math.random becomes a seeded generator whose state can be
//    read and set, so a game can be repeated and a planner can try a
//    move and take it back.
// 2. The step loop. The game runs its logic from a 27 ms setInterval.
//    The harness keeps the function instead of scheduling it, and calls
//    it once per step.
// 3. The drawing loop. The game draws from requestAnimationFrame, and,
//    importantly, also advances room transitions there. The harness
//    stops that loop and calls the game's animation update itself,
//    during transitions or when a picture is wanted, putting the dice
//    back afterwards, because drawing rolls them too.
// 4. Time. Once the harness is in control, setTimeout runs on a virtual
//    clock that moves 27 ms per step, so the game's few timed events
//    (the opening speech, the phone, the terminals) happen at the same
//    step every time.
//
// This function is serialized into the page, so it can't use anything
// from outside itself.

export interface HarnessOptions {
  seed: number;
  // Where the dev server serves the game's source modules, such as
  // "/improbable-mission/src/".
  sourceBase: string;
}

// Joystick bits, the way a recording stores one step of input.
export const UP = 1;
export const DOWN = 2;
export const LEFT = 4;
export const RIGHT = 8;
export const FIRE = 16;

export function installHarness({ seed, sourceBase }: HarnessOptions) {
  const H: any = ((window as any).__h = {});

  // ---- 1. Dice ------------------------------------------------------
  // mulberry32: small, fast, and its whole state is one 32-bit number.
  let dice = seed >>> 0;
  Math.random = () => {
    dice = (dice + 0x6d2b79f5) >>> 0;
    let t = dice;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  H.dice = { get: () => dice, set: (state: number) => (dice = state) };

  // ---- 2 and 3. The game's loops ------------------------------------
  const realSetInterval = window.setInterval.bind(window);
  const realRequestAnimationFrame = window.requestAnimationFrame.bind(window);
  (window as any).setInterval = (fn: () => void, ms?: number, ...args: unknown[]) => {
    // The step loop is the only 27 ms interval the game starts.
    if (ms === 27) {
      H.stepLoop = fn;
      return 0;
    }
    return realSetInterval(fn, ms, ...args);
  };
  window.requestAnimationFrame = (callback) => {
    // Once the step loop has been caught, the game is starting, and its
    // drawing loop ends here: the harness draws when it wants to.
    if (H.stepLoop) return 0;
    return realRequestAnimationFrame(callback);
  };

  // ---- 4. Time ------------------------------------------------------
  const realSetTimeout = window.setTimeout.bind(window);
  const realClearTimeout = window.clearTimeout.bind(window);
  let now = 0;
  let timers: { id: number; due: number; fn: () => void }[] = [];
  let nextTimer = 1_000_000;
  (window as any).setTimeout = (fn: (...a: unknown[]) => void, ms = 0, ...args: unknown[]) => {
    if (!H.inControl) return realSetTimeout(fn, ms, ...args);
    const id = nextTimer++;
    timers.push({ id, due: now + ms, fn: () => fn(...args) });
    return id;
  };
  (window as any).clearTimeout = (id?: number) => {
    const at = timers.findIndex((t) => t.id === id);
    if (at >= 0) timers.splice(at, 1);
    else realClearTimeout(id);
  };
  H.clock = {
    get: () => ({ now, timers: timers.slice() }),
    set: (state: { now: number; timers: typeof timers }) => {
      now = state.now;
      timers = state.timers.slice();
    },
  };
  // Lets the page breathe: image loads and the like finish in real time.
  H.breathe = () => new Promise((resolve) => realSetTimeout(resolve, 0));

  // ---- The game's modules -------------------------------------------
  // The dev server serves the game unbundled, so importing a module here
  // gives the very same object the running game uses.
  H.load = async () => {
    const load = (path: string) => import(/* @vite-ignore */ sourceBase + path);
    const [game, agent, elevator, keyboard, pocketComputer, scenes, layout, cheats, gameTime] = await Promise.all([
      load("game.ts"),
      load("component/agent.ts"),
      load("component/elevator.ts"),
      load("common/keyboardManager.ts"),
      load("component/pocketComputer.ts"),
      load("common/sceneManager.ts"),
      load("data/layout.ts"),
      load("common/cheats.ts"),
      load("common/gameTime.ts"),
    ]);
    Object.assign(H, {
      game: game.game,
      agent: agent.agent,
      elevator: elevator.elevator,
      keyboard: keyboard.keyboard,
      pc: pocketComputer.pocketComputer,
      scenes: scenes.sceneManager,
      layout,
      cheats: cheats.cheats,
      gameTime: gameTime.gameTime,
    });
  };

  H.takeControl = () => {
    H.inControl = true;
    H.frames = [] as number[];
  };

  // ---- Input --------------------------------------------------------
  // One step's input is a set of joystick bits. The game reads keys from
  // its keyboard manager, where a key is up, down, or latched to "hold":
  // the game latches a key to use up a press (a jump, say), and only a
  // real release clears it. So a held bit leaves a latch alone, and a
  // released bit clears it, just as a keyboard would.
  const KEYS: [number, string][] = [
    [1, "ArrowUp"],
    [2, "ArrowDown"],
    [4, "ArrowLeft"],
    [8, "ArrowRight"],
    [16, "ShiftLeft"],
  ];
  const press = (bits: number) => {
    const keys = H.keyboard.pressedKeys;
    for (const [bit, code] of KEYS) {
      if (bits & bit) {
        if (keys[code] !== "hold") keys[code] = true;
      } else {
        keys[code] = false;
      }
    }
  };

  // ---- Stepping -----------------------------------------------------
  // Whether to draw every step. Planning doesn't need pictures, and
  // drawing costs time, so it's off unless someone wants to look.
  H.draw = false;
  // Only ever turned off to show why it's on.
  H.restoreDiceAfterDrawing = true;
  H.step = (bits: number) => {
    press(bits);
    now += 27;
    timers.sort((a, b) => a.due - b.due || a.id - b.id);
    while (timers.length && timers[0].due <= now) timers.shift()!.fn();
    H.stepLoop();
    // A room transition only moves forward when the game draws, so the
    // harness draws whenever one is under way.
    if (H.game.transitionState || H.draw) {
      const before = dice;
      H.game.updateAnimation();
      if (H.restoreDiceAfterDrawing) dice = before;
    }
    H.frames.push(bits);
  };
  H.run = (bits: number, count: number) => {
    for (let i = 0; i < count; i++) H.step(bits);
  };
  // Steps with the given input until a condition holds, or gives up.
  H.until = (condition: () => boolean, limit = 2000, bits = 0) => {
    for (let i = 0; i < limit; i++) {
      if (condition()) return true;
      H.step(bits);
    }
    return condition();
  };

  // ---- Reading the game ---------------------------------------------
  H.scene = () => H.scenes.getScene();
  H.inTransition = () => !!H.game.transitionState;
  H.status = () => {
    const position = H.elevator.getCurrentPosition();
    return {
      step: H.frames?.length ?? 0,
      scene: H.scene(),
      room: H.game.roomId,
      x: H.agent.x,
      y: H.agent.y,
      action: H.agent.action,
      shaft: position.x,
      elevatorY: position.y,
      pieces: H.pc.getFoundedPieces(),
      solved: H.pc.getSolvedPuzzles(),
      password: H.game.getSolvedPassword(),
    };
  };

  // ---- Replay -------------------------------------------------------
  // Plays recorded input back. The pocket computer draws puzzle pieces
  // from images that load in real time, and the game compares their
  // pixels when pieces are stacked, so while it's open each step waits
  // for every piece image to finish loading.
  const piecesLoaded = async () => {
    for (let i = 0; i < 400; i++) {
      const pieces = [H.pc.grabbedPuzzle, ...H.pc.desktop]
        .filter(Boolean)
        .flatMap((piece: any) => [piece, ...piece.getOverlapPuzzles()]);
      if (pieces.every((piece: any) => piece.imageData?.complete)) return;
      await H.breathe();
    }
  };
  H.replay = async (frames: number[]) => {
    // Recordings are played back with every step drawn, which is how
    // the player itself works the pocket computer.
    H.draw = true;
    const firstStepIn: Record<string, number> = {};
    for (let i = 0; i < frames.length; i++) {
      if (H.pc.getState() !== "map") await piecesLoaded();
      H.step(frames[i]);
      const scene = H.scene();
      if (!(scene in firstStepIn)) firstStepIn[scene] = i + 1;
      if (i % 500 === 0) await H.breathe();
    }
    return { firstStepIn, status: H.status() };
  };
}
