import type { Page } from "@playwright/test";

// Every distinct color on the game canvas, as six-digit hex.
export function canvasColors(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const canvas = document.getElementById("game") as HTMLCanvasElement;
    const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
    const hex = (v: number) => v.toString(16).padStart(2, "0");
    const seen = new Set<string>();
    for (let i = 0; i < data.length; i += 4) seen.add(hex(data[i]) + hex(data[i + 1]) + hex(data[i + 2]));
    return [...seen];
  });
}
