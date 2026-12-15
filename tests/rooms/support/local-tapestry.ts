import { test as base, expect, type Page } from "@playwright/test";
import { installDriver, type Segment, type State } from "./driver.ts";
import { installOwnedTime } from "./time.ts";

// The room checks work with a local build of Tapestry, served by the
// game's own dev server, because they read the game's state from its
// source modules, as the game's own room checker does. To run them,
// clone the game and start the server:
//
//   git clone https://github.com/jeffnyman/tapestry.git
//   cd tapestry
//   npm ci
//   npx vite --port 5398 --strictPort
//
// TAPESTRY_DEV_URL points somewhere else if need be.

export const DEV_URL = process.env.TAPESTRY_DEV_URL ?? "http://localhost:5398/";

// Tests here skip, with directions, when the dev server isn't running.
// Every page also collects the errors it throws, for a final check.
export const test = base.extend<{ pageErrors: string[] }, { devServer: boolean }>({
  devServer: [
    async ({}, use) => {
      const up = await fetch(DEV_URL).then(
        (response) => response.ok,
        () => false,
      );
      await use(up);
    },
    { scope: "worker" },
  ],
  pageErrors: async ({}, use) => use([]),
  page: async ({ page, devServer, pageErrors }, use) => {
    test.skip(!devServer, `start Tapestry's dev server at ${DEV_URL} (see tests/rooms/support/local-tapestry.ts)`);
    page.on("pageerror", (error) => pageErrors.push(error.message));
    await use(page);
    expect.soft(pageErrors, "no page errors").toEqual([]);
  },
});

export { expect };

// Runs the fake clock until what was started in the page is done. Time
// in the game stops by itself when it is, so running the clock a little
// past that changes nothing.
async function untilDone(page: Page): Promise<State> {
  for (;;) {
    const result = await page.evaluate(() => ((window as any).__rc.done ? (window as any).__rc.result : null));
    if (result) return result;
    await page.clock.runFor(1000);
  }
}

export async function move(page: Page, segments: Segment[], { release = true, watch }: { release?: boolean; watch?: string } = {}) {
  await page.evaluate(
    ([segments, release, watch]) => (window as any).__rc.move(segments, release, watch),
    [segments, release, watch] as const,
  );
  return untilDone(page);
}

// Game time passes with no keys held and no move under way.
export async function idle(page: Page, ms: number) {
  await page.evaluate((ms) => (window as any).__rc.idle(ms), ms);
  return untilDone(page);
}

export function state(page: Page): Promise<State> {
  return page.evaluate(() => (window as any).__rc.state());
}

// Gets a freshly loaded room ready: reads its passage, if it has one,
// and installs the driver.
//
// The original waits 700 ms of real time after loading a room, and the
// game runs meanwhile, so every one of its room checks begins about 42
// steps into the loop. Some of them depend on that (see room 12's
// cautious run, and timing.spec.ts). So the same 700 ms of game time
// passes here, on purpose and by the clock.
export const LEAD_IN_MS = 700;

export async function prepare(page: Page, { leadIn = LEAD_IN_MS } = {}) {
  await expect(page.locator("canvas")).toBeVisible();
  await page.clock.runFor(100);
  await page.evaluate(installDriver, new URL("src/", DEV_URL).pathname);
  if (leadIn) await idle(page, leadIn);
  // Drawing is most of the work in a step, and none of the game's logic
  // depends on it, so the checks draw at the game's lowest quality
  // setting (its 4 key) unless ROOMS_QUALITY asks for another (1 to 4).
  await page.keyboard.press(`Digit${process.env.ROOMS_QUALITY ?? 4}`);
  // A passage ignores keys for its first 900 ms of game time. The
  // original waits for it, presses Enter, and waits 300 ms more.
  if (await page.locator(".quote-overlay.visible").count()) {
    await idle(page, 1000);
    await page.keyboard.press("Enter");
    await idle(page, 300);
  }
}

// Opens the game with these address parameters (none: the title), with
// time standing still until a move or idle() lets it run.
export async function openGame(page: Page, params: Record<string, string> = {}, { leadIn }: { leadIn?: number } = {}) {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(1000);
  await page.addInitScript(installOwnedTime);
  const url = new URL(DEV_URL);
  for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
  await page.goto(url.href);
  await prepare(page, { leadIn });
}

// Opens a room by number. `keep` tries a different quiet limit on past
// selves, and `loom` a loom of that size (both the game's dev options).
export function openRoom(page: Page, room: number, { keep, loom, leadIn }: { keep?: string; loom?: number; leadIn?: number } = {}) {
  return openGame(
    page,
    { room: String(room), ...(keep ? { keep } : {}), ...(loom ? { loom: String(loom) } : {}) },
    { leadIn },
  );
}

// Lets game time pass until the open passage takes keys (it ignores them
// for its first 900 ms).
export async function untilPassageReady(page: Page) {
  for (let i = 0; i < 80; i++) {
    if (await page.locator(".quote-overlay.ready").count()) return;
    await idle(page, 100);
  }
  throw new Error("the passage never became ready");
}

// The address of the game's source modules, for imports in the page.
export const SOURCE = new URL("src/", DEV_URL).pathname;
