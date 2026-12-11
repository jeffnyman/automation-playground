import { expect, type Page } from "@playwright/test";
import { GAMES } from "./games.ts";
import { seedMathRandom } from "./seeded-random.ts";

// A black-box view of Improbable Mission: the test presses keys, moves
// the clock, and looks at the canvas. Nothing here reads the game's own
// state, which the bundled build doesn't expose anyway.
//
// What the test does control is the environment the game runs in: the
// clock, the random numbers, the tower layout (through the game's own
// ?map= flag) and reduced motion, which skips the opening crawl.
//
// The game runs its logic on a fixed 27 ms timer, so under the fake
// clock, moving time on by 27 ms runs exactly one step of the game.

export const TICK_MS = 27;

// The canvas shows the C64's 320 by 200 screen at three times the size.
// Regions below are in C64 pixels.
const SCALE = 3;

export interface Region {
  x: number;
  y: number;
  w: number;
  h: number;
}

// Above the pocket computer, where the elevator scene is drawn.
export const PLAY_AREA: Region = { x: 0, y: 0, w: 320, h: 120 };
// The left half of it: the shaft wall and corridor beside the elevator.
export const LEFT_OF_ELEVATOR: Region = { x: 0, y: 0, w: 128, h: 120 };
// The pocket computer's three buttons on the left, which never change.
const POCKET_COMPUTER_BUTTONS: Region = { x: 8, y: 126, w: 30, h: 70 };
// The pocket computer's screen, where it draws the map.
export const MAP_SCREEN: Region = { x: 64, y: 136, w: 160, h: 54 };

export type Scene = "elevator" | "room";

export interface OpenOptions {
  // The tower layout, from 0 to 10.
  map: number;
  seed: number;
  palette?: string;
  sound?: "on" | "off";
}

export class ImprobableScreen {
  private constructor(
    readonly page: Page,
    // What the pocket computer's buttons look like, so the test can
    // tell whether the pocket computer is on the screen.
    private buttons: string,
  ) {}

  // Opens the game on a given tower layout, accepts the mission and
  // waits out the opening speech, until the pocket computer appears
  // and the agent can move.
  static async open(page: Page, { map, seed, palette, sound }: OpenOptions) {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.addInitScript(seedMathRandom, seed);
    // The clock stands still until the game is running. The game's
    // files load in real time, and if the clock moved meanwhile, the
    // game would start at a different moment on every run. Its steps
    // and its drawing run on separate timers, so that moment decides
    // which steps get drawn.
    await page.clock.install({ time: 0 });
    await page.clock.pauseAt(1000);

    // The fake clock's animation frames keep to a 16 ms beat counted
    // from when the page began, which lands a millisecond or two
    // differently on every run, while the game's own timer counts from
    // the clock. Frames on an ordinary 16 ms timer keep the two in step.
    // This has to come after the clock is installed, to use its timers.
    await page.addInitScript(() => {
      window.requestAnimationFrame = (callback) => window.setTimeout(() => callback(performance.now()), 16);
      window.cancelAnimationFrame = (handle) => window.clearTimeout(handle);
    });

    // Settings are chosen the way a returning player has them: picked
    // in an earlier visit, and remembered. Switching the palette in the
    // middle of a game is another matter (see improbable-play.spec.ts).
    if (palette || sound) {
      await startGame(page, map);
      if (palette) await page.click(`.palette[data-palette="${palette}"]`);
      if (sound) await chooseSound(page, sound);
      await page.reload();
    }
    await startGame(page, map);

    // Let it draw the elevator.
    await page.clock.runFor(500);
    const before = await fingerprint(page, POCKET_COMPUTER_BUTTONS);

    // The speech plays over a still screen. When it ends, the pocket
    // computer slides into the bottom of the screen.
    await expect
      .poll(async () => {
        await page.clock.runFor(500);
        return (await fingerprint(page, POCKET_COMPUTER_BUTTONS)) !== before;
      }, { timeout: 20_000, intervals: [0] })
      .toBe(true);

    return new ImprobableScreen(page, await fingerprint(page, POCKET_COMPUTER_BUTTONS));
  }

  // The whole screen as palette indexes, one byte per pixel, with 255
  // for any color that isn't in the palette, such as the blended edges
  // of anti-aliased text. Comes back base64-encoded, which is far
  // quicker to pass out of the page than an array of numbers.
  paletteIndexes(palette: readonly string[]): Promise<string> {
    return this.page.evaluate((palette) => {
      const canvas = document.getElementById("game") as HTMLCanvasElement;
      const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
      const index = new Map(palette.map((hex, i) => [parseInt(hex, 16), i]));
      const out = new Uint8Array(data.length / 4);
      for (let i = 0; i < out.length; i++) {
        out[i] = index.get((data[i * 4] << 16) | (data[i * 4 + 1] << 8) | data[i * 4 + 2]) ?? 255;
      }
      let binary = "";
      for (let i = 0; i < out.length; i += 0x8000) binary += String.fromCharCode(...out.subarray(i, i + 0x8000));
      return btoa(binary);
    }, palette);
  }

  // Switches palettes in the middle of a game. The new colors show on
  // the next frame the game draws.
  async switchPalette(name: string) {
    const inElevator = (await this.scene()) === "elevator";
    await this.page.click(`.palette[data-palette="${name}"]`);
    await this.ticks(4);
    if (inElevator) this.buttons = await fingerprint(this.page, POCKET_COMPUTER_BUTTONS);
  }

  async ticks(count = 1) {
    await this.page.clock.runFor(count * TICK_MS);
  }

  // Holds keys down for a number of game steps, then lets go.
  async hold(keys: string[], ticks: number) {
    for (const key of keys) await this.page.keyboard.down(key);
    await this.ticks(ticks);
    for (const key of keys) await this.page.keyboard.up(key);
  }

  // Holds keys down until the condition holds, checking every step.
  // Returns the number of steps it took.
  async holdUntil(keys: string[], condition: () => Promise<boolean>, limit: number) {
    for (const key of keys) await this.page.keyboard.down(key);
    try {
      for (let ticks = 1; ticks <= limit; ticks++) {
        await this.ticks();
        if (await condition()) return ticks;
      }
      throw new Error(`still waiting after holding ${keys.join("+")} for ${limit} steps`);
    } finally {
      for (const key of keys) await this.page.keyboard.up(key);
    }
  }

  fingerprint(region: Region) {
    return fingerprint(this.page, region);
  }

  // A fingerprint of the whole screen that ignores which colors are
  // used, and keeps only which pixels share a color. Each color is
  // renamed by the order it first appears in, so a picture and the
  // same picture recolored have the same shape.
  shape(): Promise<string> {
    return this.page.evaluate(() => {
      const canvas = document.getElementById("game") as HTMLCanvasElement;
      const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
      const names = new Map<number, number>();
      let a = 0x811c9dc5;
      let b = 0;
      for (let i = 0; i < data.length; i += 4) {
        const color = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
        let name = names.get(color);
        if (name === undefined) names.set(color, (name = names.size));
        a = Math.imul(a ^ name, 0x01000193);
        b = (Math.imul(b, 31) + name) | 0;
      }
      return `${names.size}:${(a >>> 0).toString(16)}${(b >>> 0).toString(16)}`;
    });
  }

  async scene(): Promise<Scene> {
    return (await fingerprint(this.page, POCKET_COMPUTER_BUTTONS)) === this.buttons ? "elevator" : "room";
  }

  // Runs the game until a region stops changing for a while. Returns
  // the number of steps it took.
  async settle(region: Region, { quiet = 10, limit = 1000 } = {}) {
    let last = await this.fingerprint(region);
    let unchanged = 0;
    for (let ticks = 1; ticks <= limit; ticks++) {
      await this.ticks();
      const now = await this.fingerprint(region);
      unchanged = now === last ? unchanged + 1 : 0;
      last = now;
      if (unchanged >= quiet) return ticks - quiet;
    }
    throw new Error(`the screen was still changing after ${limit} steps`);
  }

  // How many pixels of the pocket computer's screen are something
  // other than its background color: the explored map, and the marker.
  mapPixels() {
    return this.page.evaluate(({ region, scale }) => {
      const canvas = document.getElementById("game") as HTMLCanvasElement;
      const { data } = canvas
        .getContext("2d")!
        .getImageData(region.x * scale, region.y * scale, region.w * scale, region.h * scale);
      const counts = new Map<number, number>();
      for (let i = 0; i < data.length; i += 4) {
        const color = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
        counts.set(color, (counts.get(color) ?? 0) + 1);
      }
      const background = Math.max(...counts.values());
      return data.length / 4 - background;
    }, { region: MAP_SCREEN, scale: SCALE });
  }
}

// Loads the game and accepts the mission, with the clock standing
// still, and waits until the game is about to run.
async function startGame(page: Page, map: number) {
  await page.goto(`${GAMES.improbable}?map=${map}`);
  await page.click("#accept");

  // The last thing the game does before it starts is size its
  // canvas to fit the window.
  await expect(page.locator("#game")).toHaveAttribute("style", /width/, { timeout: 20_000 });
}

// In a browser without Web Audio, the game crosses out its sound
// switch, and plays silently whatever it's set to.
async function chooseSound(page: Page, sound: "on" | "off") {
  const choice = page.locator(`.sound-${sound}`);
  if ((await choice.getAttribute("title")) === "Audio not supported in this browser") return;
  await choice.click();
}

// A short summary of what a region of the canvas looks like: equal
// fingerprints mean, as near as makes no difference, equal pixels.
function fingerprint(page: Page, region: Region): Promise<string> {
  return page.evaluate(({ region, scale }) => {
    const canvas = document.getElementById("game") as HTMLCanvasElement;
    const { data } = canvas
      .getContext("2d")!
      .getImageData(region.x * scale, region.y * scale, region.w * scale, region.h * scale);
    let a = 0x811c9dc5;
    let b = 0;
    for (let i = 0; i < data.length; i += 4) {
      const color = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
      a = Math.imul(a ^ color, 0x01000193);
      b = (Math.imul(b, 31) + color) | 0;
    }
    return `${(a >>> 0).toString(16)}${(b >>> 0).toString(16)}`;
  }, { region, scale: SCALE });
}
