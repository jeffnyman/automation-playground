import { expect, type Page } from "@playwright/test";
import { GAMES } from "./games.ts";
import { seedMathRandom } from "./seeded-random.ts";

// A black-box view of Tapestry: the test presses keys, moves the clock,
// and looks at what the page shows. Nothing here reads the game's own
// state, which the bundled build doesn't expose.
//
// Two things the page does show turn out to be enough. Passages, the
// quotations some rooms open with, are ordinary page elements. And the
// game saves the journey in localStorage each time the wraith goes
// through an exit: which room is next, and, for every room behind it,
// the path the wraith walked, one pass of thread per loop of time.
//
// The game updates 60 times a second from its animation frames, using
// however much time has passed. Under the fake clock, animation frames
// come every 16 ms, and the game runs one update per 16.7 ms of the
// clock's time, so holding a key for a given time always holds it for
// the same updates.

export const SAVE_KEY = "tapestry.journey";

// Keys by what they do in the game.
export const KEYS = { L: "ArrowLeft", R: "ArrowRight", J: "ArrowUp" } as const;

// One part of a route: hold some keys (any of L, R and J, or none) for
// a time in milliseconds of the game's clock.
export type Move = [keys: string, ms: number];

export interface SavedPoint {
  x: number;
  y: number;
}

// The saved journey, as the game stores it (src/save.ts in the game).
// Positions are world pixels, y-up, rounded to whole pixels.
export interface Journey {
  v: number;
  // The room to go back to, counting from 0.
  room: number;
  threads: {
    room: number;
    // One pass per loop of time: x, y pairs, one every 3 updates.
    segments: { p: number[] }[];
    knots: unknown[];
    marks: unknown[];
    skipped: boolean;
    // Updates spent in the room, every loop counted.
    steps?: number;
  }[];
  // Where each room's past selves stood when the wraith left.
  leftBehind: [number, { x: number; y: number; look: unknown }[]][];
}

export interface OpenOptions {
  seed?: number;
  // An address other than the live site, such as a local build.
  url?: string;
}

export class TapestryScreen {
  private constructor(readonly page: Page) {}

  // Opens the title screen, with the clock standing still until the
  // test moves it.
  static async open(page: Page, { seed = 1, url = GAMES.tapestry }: OpenOptions = {}) {
    await page.setViewportSize({ width: 1280, height: 720 });
    // The game's dice only decide looks: when the wraith blinks, how
    // the gem shimmers. Seeded anyway, so screenshots repeat.
    await page.addInitScript(seedMathRandom, seed);
    await page.clock.install({ time: 0 });
    await page.clock.pauseAt(1000);
    // Two more clocks start when the page does, a millisecond or two
    // differently on every run: the fake clock's animation frames, and
    // its performance.now(). The game's movement only uses differences
    // in time, but its animations (the wraith's head bob, say) use the
    // time itself. So both are tied to the fake Date.now(), which starts
    // where the clock was paused.
    await page.addInitScript(() => {
      const start = Date.now();
      performance.now = () => Date.now() - start;
      window.requestAnimationFrame = (callback) => window.setTimeout(() => callback(performance.now()), 16);
      window.cancelAnimationFrame = (handle) => window.clearTimeout(handle);
    });
    await page.goto(url);
    await expect(page.locator("canvas")).toBeVisible();
    const screen = new TapestryScreen(page);
    await screen.wait(500);
    return screen;
  }

  async wait(ms: number) {
    await this.page.clock.runFor(ms);
  }

  // The passage on screen, if any: the box the game puts over a room
  // when the wraith first enters it.
  passage() {
    return this.page.locator(".quote-overlay.visible");
  }

  // Reads the passage until the game lets it go (it ignores keys for
  // its first 900 ms), then dismisses it.
  async dismissPassage() {
    await expect(this.passage()).toBeVisible();
    await this.wait(1000);
    await expect(this.page.locator(".quote-overlay.ready")).toBeVisible();
    await this.page.keyboard.press("Enter");
    await this.wait(100);
    await expect(this.passage()).toBeHidden();
  }

  async hold(keys: string, ms: number) {
    const codes = [...keys].map((k) => KEYS[k as keyof typeof KEYS]);
    for (const code of codes) await this.page.keyboard.down(code);
    await this.wait(ms);
    for (const code of codes) await this.page.keyboard.up(code);
  }

  async play(route: Move[]) {
    for (const [keys, ms] of route) await this.hold(keys, ms);
  }

  // Holds keys until the journey is saved with a later room: the wraith
  // went through an exit. Lets go at once, so the next room starts from
  // rest. Returns how long it took.
  async holdUntilSaved(keys: string, limitMs = 10_000) {
    const before = (await this.journey())?.room ?? -1;
    const codes = [...keys].map((k) => KEYS[k as keyof typeof KEYS]);
    for (const code of codes) await this.page.keyboard.down(code);
    try {
      for (let ms = 16; ms <= limitMs; ms += 16) {
        await this.wait(16);
        if (((await this.journey())?.room ?? -1) > before) return ms;
      }
      throw new Error(`no room was finished after holding ${keys} for ${limitMs} ms`);
    } finally {
      for (const code of codes) await this.page.keyboard.up(code);
    }
  }

  async journey(): Promise<Journey | null> {
    const text = await this.page.evaluate((key) => localStorage.getItem(key), SAVE_KEY);
    return text ? JSON.parse(text) : null;
  }
}
