import { expect, test, type Page } from "@playwright/test";
import { GAMES } from "../support/games.ts";
import { PALETTES, type PaletteName } from "../support/c64-palettes.ts";

// Black-box: the deployed game is a bundle, so none of its state is
// reachable from the page. What the test can see is the DOM around
// the game, localStorage, and the canvas pixels themselves.
//
// The game runs on a fake clock, so the scene only moves when the test
// advances time. Reduced motion makes the game skip its opening crawl.

test.use({ contextOptions: { reducedMotion: "reduce" } });

async function acceptMission(page: Page) {
  await page.click("#accept");
  await expect(page.locator("#app")).toBeVisible();

  // Sprite sheets load over the network in real time, so keep nudging
  // the clock until the first room has actually been drawn.
  await expect
    .poll(async () => {
      await page.clock.runFor(500);
      return (await canvasColors(page)).length;
    }, { timeout: 20_000 })
    .toBeGreaterThan(4);
}

// Every distinct color on the game canvas, as six-digit hex.
function canvasColors(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const canvas = document.getElementById("game") as HTMLCanvasElement;
    const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
    const hex = (v: number) => v.toString(16).padStart(2, "0");
    const seen = new Set<string>();
    for (let i = 0; i < data.length; i += 4) seen.add(hex(data[i]) + hex(data[i + 1]) + hex(data[i + 2]));
    return [...seen];
  });
}

async function choosePalette(page: Page, name: PaletteName) {
  await page.click(`.palette[data-palette="${name}"]`);
  // The new colors show up on the next frame the game draws.
  await page.clock.runFor(100);
}

test.beforeEach(async ({ page }) => {
  await page.clock.install();
  await page.goto(GAMES.improbable);
});

for (const name of Object.keys(PALETTES) as PaletteName[]) {
  test(`the ${name} palette paints every pixel`, async ({ page }) => {
    await acceptMission(page);

    await choosePalette(page, name);

    for (const color of await canvasColors(page)) {
      expect(PALETTES[name], `canvas color #${color}`).toContain(color);
    }
  });
}

test("the chosen palette survives a reload", async ({ page }) => {
  await acceptMission(page);
  await choosePalette(page, "pc64");

  await page.reload();
  await acceptMission(page);

  await expect(page.locator(".palette.active")).toHaveAttribute("data-palette", "pc64");
  for (const color of await canvasColors(page)) {
    expect(PALETTES.pc64, `canvas color #${color}`).toContain(color);
  }
});
